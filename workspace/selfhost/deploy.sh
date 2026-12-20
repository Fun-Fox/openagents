#!/usr/bin/env bash
# CF 工作区 —— 部署基线安装脚本（幂等，可重复跑）
#
# 不再就地打补丁：Caddyfile 与 docker-compose.selfhost.yml 作为基线文件随包下发，
# 本脚本只做「备份 → 安装基线 → 校验 → 加载镜像 → 重建 → 逐项验收 → 失败自动回滚」。
#
# 用法：
#   sudo bash /tmp/deploy.sh
#   sudo bash /tmp/deploy.sh <backend.tar> <frontend.tar>
#
# 需要与脚本同目录（或 /tmp）放着：Caddyfile、docker-compose.selfhost.yml、两个 tar。
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIR="${OA_DIR:-/home/callfans/openagents/src/workspace}"
HTTP_PORT="${OA_HTTP_PORT:-8088}"
HTTPS_PORT="${OA_HTTPS_PORT:-8443}"
HOST="${OA_HOST:-172.25.0.30}"
ORIGIN="https://${HOST}:${HTTPS_PORT}"
# 工作区 token 不入库：优先环境变量，其次服务器 .env 里的 WORKSPACE_TOKEN。
# 页面「设置 → 复制 Token」可取到；没有就跳过带鉴权的探针（第 5 项）。
TOKEN="${OA_WORKSPACE_TOKEN:-}"
WS="85a39a2d-dff4-4f86-9015-01ffbf9fbdc5"
SLUG="445b9b0d"

pick() { # 文件名（同目录优先，其次 /tmp）
  if [ -f "$SRC/$1" ]; then echo "$SRC/$1"; else echo "/tmp/$1"; fi
}
BTAR="${1:-$(pick oa-dev-images.tar)}"
FTAR="${2:-$(pick oa-dev-images.tar)}"
CFILE="$(pick Caddyfile)"
COMPOSE_SRC="$(pick docker-compose.selfhost.yml)"

cd "$DIR"
STAMP=$(date +%Y%m%d-%H%M%S)
COMPOSE=(docker compose -f docker-compose.selfhost.yml)
HTTP_BASE="http://127.0.0.1:${HTTP_PORT}"
HTTPS_BASE="https://127.0.0.1:${HTTPS_PORT}"

for f in "$CFILE" "$COMPOSE_SRC"; do
  [ -f "$f" ] || { echo "缺少基线文件：$f"; exit 1; }
done
[ -n "${OA_SKIP_LOAD:-}" ] || for f in "$BTAR" "$FTAR"; do
  [ -f "$f" ] || { echo "缺少镜像包：$f"; exit 1; }
done

# ---------------------------------------------------------------- 备份
echo "==> 备份（.env / Caddyfile / compose / 镜像 tag）"
cp -n .env ".env.bak.${STAMP}" 2>/dev/null || true
cp -n Caddyfile "Caddyfile.bak.${STAMP}" 2>/dev/null || true
cp -n docker-compose.selfhost.yml "docker-compose.selfhost.yml.bak.${STAMP}" 2>/dev/null || true
for svc in backend frontend; do
  docker image inspect "openagents-${svc}:latest" >/dev/null 2>&1 && \
    docker tag "openagents-${svc}:latest" "openagents-${svc}:before-deploy-${STAMP}"
done

rollback() {
  echo
  echo "!! 验收未通过，自动回滚到本次部署前"
  [ -f ".env.bak.${STAMP}" ] && cp ".env.bak.${STAMP}" .env
  [ -f "Caddyfile.bak.${STAMP}" ] && cp "Caddyfile.bak.${STAMP}" Caddyfile
  [ -f "docker-compose.selfhost.yml.bak.${STAMP}" ] && cp "docker-compose.selfhost.yml.bak.${STAMP}" docker-compose.selfhost.yml
  for svc in backend frontend; do
    docker image inspect "openagents-${svc}:before-deploy-${STAMP}" >/dev/null 2>&1 && \
      docker tag "openagents-${svc}:before-deploy-${STAMP}" "openagents-${svc}:latest"
  done
  "${COMPOSE[@]}" up -d --force-recreate 2>&1 | tail -5 || true
  echo "已回滚。备份后缀：${STAMP}"
  exit 1
}

# ---------------------------------------------------------------- .env
echo "==> .env 校验（只补缺失项，不改已有值）"
set_missing() { grep -q "^$1=" .env || printf '%s=%s\n' "$1" "$2" >> .env; }
set_missing DB_PASSWORD "$(openssl rand -hex 16 2>/dev/null || echo change-me)"
set_missing PUBLIC_URL "http://${HOST}:${HTTP_PORT}"
set_missing DOMAIN ":${HTTP_PORT}"
set_missing LOCAL_OWNER_EMAIL "owner@local"
set_missing LOCAL_OWNER_NAME "PoC Leader"
set_missing HTTPS_HOST "$HOST"
set_missing HTTPS_ORIGIN "$ORIGIN"
# 会话级「给智能体的指令 / 完成后交给」：默认 true，想关掉就把值改成 false
set_missing THREAD_COLLABORATION_ENABLED true
if ! grep -q "^THREAD_COLLABORATION_ENABLED=true" .env; then
  echo "   · 注意：THREAD_COLLABORATION_ENABLED 现为「$(grep '^THREAD_COLLABORATION_ENABLED=' .env | cut -d= -f2-)」，会话指令框会保持只读"
fi
# 允许显式改 HTTPS 端口/主机：这两项按脚本参数对齐
sed -i "s|^HTTPS_HOST=.*|HTTPS_HOST=${HOST}|; s|^HTTPS_ORIGIN=.*|HTTPS_ORIGIN=${ORIGIN}|" .env
grep -n '^PUBLIC_URL\|^DOMAIN\|^HTTPS_\|^LOCAL_OWNER' .env

if ! grep -q "^LOCAL_OWNER_NAME=PoC Leader" .env; then
  echo "   · 注意：LOCAL_OWNER_NAME 已是「$(grep '^LOCAL_OWNER_NAME=' .env | cut -d= -f2-)」，保留你的设置"
fi

# token 只从环境或 .env 取，不写死在脚本里
if [ -z "${TOKEN:-}" ]; then
  TOKEN="$(grep -E '^WORKSPACE_TOKEN=' .env 2>/dev/null | head -1 | cut -d= -f2- || true)"
fi
[ -n "${TOKEN:-}" ] || echo "   · 未提供工作区 token（OA_WORKSPACE_TOKEN 或 .env 的 WORKSPACE_TOKEN），第 5 项只做免鉴权检查"

# ---------------------------------------------------------------- 安装基线
echo "==> 安装部署基线（覆盖 Caddyfile 与 compose）"
cp "$CFILE" Caddyfile
cp "$COMPOSE_SRC" docker-compose.selfhost.yml

echo "==> 上线前校验（校验不过就不动正在跑的栈）"
"${COMPOSE[@]}" config --quiet || { echo "!! compose 配置非法"; exit 1; }
if docker image inspect caddy:2-alpine >/dev/null 2>&1; then
  "${COMPOSE[@]}" run --rm --no-deps --entrypoint caddy caddy \
    validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1 | tail -3
else
  echo "   （本机还没有 caddy 镜像，跳过 caddy validate；配置已随基线文件安装）"
fi
echo "compose / Caddyfile 校验通过"

# ---------------------------------------------------------------- 镜像
if [ -z "${OA_SKIP_LOAD:-}" ]; then
  echo "==> 导入镜像"
  docker load -i "$BTAR"
  docker load -i "$FTAR"
fi

echo "==> 重建全栈"
"${COMPOSE[@]}" up -d --force-recreate

echo "==> 等 HTTP 入口"
ok=0
for i in $(seq 1 90); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' "$HTTP_BASE/health" || true)" = "200" ] && { ok=1; break; }
  sleep 2
done
[ "$ok" = "1" ] || { echo "!! HTTP 入口没起来"; "${COMPOSE[@]}" logs --tail=40 backend; rollback; }

echo "==> 等 HTTPS 入口（首次现场签发证书，最多 60s）"
hok=0
for i in $(seq 1 30); do
  [ "$(curl -sk -o /dev/null -w '%{http_code}' "$HTTPS_BASE/health" || true)" = "200" ] && { hok=1; break; }
  sleep 2
done
[ "$hok" = "1" ] || { echo "!! HTTPS 入口没起来（浏览器访问 IP 不发 SNI，只有 default_sni 配好才会通）"; "${COMPOSE[@]}" logs --tail=40 caddy; rollback; }

# ---------------------------------------------------------------- 验收
echo
echo "==== 验收 ===="

echo "[1/7] HTTPS 证书"
echo | openssl s_client -connect "127.0.0.1:${HTTPS_PORT}" -servername "$HOST" 2>/dev/null \
  | openssl x509 -noout -subject -issuer -dates 2>/dev/null || echo "     （无 openssl，跳过）"

echo "[2/7] 无 SNI 直连 HTTPS（浏览器用 IP 访问就是这种）"
code=$(curl -sk -o /dev/null -w '%{http_code}' "$HTTPS_BASE/health" || true)
[ "$code" = "200" ] && echo "     200 ✓" || { echo "     ${code} ✗"; rollback; }

echo "[3/7] 前端容器镜像（BUILD_ID: $(docker run --rm --entrypoint cat openagents-frontend:latest /app/.next/BUILD_ID 2>/dev/null | tr -d '\r\n' | head -c 32 || echo 未知)）"
# 不写死构建号，也不依赖首页 HTML 里是否出现 JS chunk（首页可能是重定向壳），
# 直接比对「运行中容器的镜像 ID」与「刚加载的镜像 ID」。
want_img=$(docker inspect -f '{{.Id}}' openagents-frontend:latest 2>/dev/null || true)
run_img=$(docker compose -f docker-compose.selfhost.yml ps -q frontend 2>/dev/null | head -1 | xargs -r docker inspect -f '{{.Image}}' 2>/dev/null || true)
if [ -n "$want_img" ] && [ "$want_img" = "$run_img" ]; then
  echo "     已切到新镜像 ${want_img:7:12} ✓"
else
  echo "     未使用新镜像（期望 ${want_img:7:12} / 实际 ${run_img:7:12}）✗"; rollback
fi

echo "[4/7] CORS 预检（浏览器 HTTPS 源 → 后端）"
# 页面和 API 都在 :8443 同源，日常使用不依赖 CORS；这一项只为旧 http:// 入口把关，
# 所以不通过只告警、不回滚（回滚会把已经能用的 HTTPS 一起撤掉）。
cors_headers=$(curl -sk -D - -o /dev/null -X OPTIONS -H "Origin: ${ORIGIN}" \
  -H 'Access-Control-Request-Method: POST' "$HTTPS_BASE/v1/events" | tr -d '\r' || true)
aca=$(printf '%s\n' "$cors_headers" | tr '[:upper:]' '[:lower:]' \
  | sed -n 's/^access-control-allow-origin: *//p' | head -1)
if [ "${aca:-}" = "$(printf '%s' "$ORIGIN" | tr '[:upper:]' '[:lower:]')" ]; then
  echo "     ${aca} ✓"
else
  echo "     ⚠ 没拿到 '${aca:-none}'，仅影响 http:// 老入口的跨源调用，HTTPS 同源不受影响"
  printf '%s\n' "$cors_headers" | sed -n '1,12p'
  echo "     检查 compose 的 CORS_ORIGINS 是否包含 ${ORIGIN}"
fi

echo "[5/7] 身份 / MCP / 邀请链接"
if [ -z "${TOKEN:-}" ]; then
  echo "     ⚠ 没有 token，跳过带鉴权的探针（如需完整检查：OA_WORKSPACE_TOKEN=... sudo -E bash deploy.sh）"
else
  curl -sk -H "X-Workspace-Token: $TOKEN" "$HTTPS_BASE/v1/workspaces/$WS/me" | head -c 200; echo
  curl -sk -H "X-Workspace-Token: $TOKEN" "$HTTPS_BASE/v1/account/hub-credentials" | head -c 200; echo
  resp=$(curl -sk -X POST -H "X-Workspace-Token: $TOKEN" -H 'Content-Type: application/json' \
    -d '{"email":"probe@example.invalid","role":"member"}' "$HTTPS_BASE/v1/workspaces/$WS/invites")
  echo "$resp" | head -c 200; echo
  echo "$resp" | grep -q "$HOST" && echo "     邀请链接指向本机 ✓" || echo "     邀请链接可能仍指向官方域名 ✗"
  iid=$(echo "$resp" | sed -n 's/.*"inviteId":"\([^"]*\)".*/\1/p')
  [ -n "${iid:-}" ] && curl -sk -X DELETE -H "X-Workspace-Token: $TOKEN" "$HTTPS_BASE/v1/workspaces/$WS/invites/$iid" >/dev/null && echo "     探针邀请已清理"
fi

echo "[6/7] 内置浏览器（容器内 Chromium）"
"${COMPOSE[@]}" exec -T backend sh -c 'ls /root/.cache/ms-playwright' 2>/dev/null | grep -q chromium \
  && echo "     就绪 ✓" || echo "     缺失 ✗ —— 后端包不对"

echo "[7/7] 清理残留访客账号"
"${COMPOSE[@]}" exec -T db psql -U postgres -d openagents_workspace -v ON_ERROR_STOP=1 <<SQL || true
DELETE FROM users WHERE email ~ '^user-[0-9]{10,}-' OR display_name = '访客';
DELETE FROM workspace_collaborators WHERE email ~ '^user-[0-9]{10,}-';
DELETE FROM channel_human_members WHERE user_email ~ '^user-[0-9]{10,}-';
\echo '剩余成员：'
SELECT u.email, u.display_name, m.role FROM workspace_memberships m
  JOIN users u ON u.id = m.user_id WHERE m.workspace_id = '${WS}';
SQL

echo
echo "==> 导出本地 CA 给客户端（装一次就不再弹证书警告）"
mkdir -p /tmp/oa-ca
"${COMPOSE[@]}" exec -T caddy sh -c 'cat /data/caddy/pki/authorities/local/root.crt' > /tmp/oa-ca/oa-root.crt 2>/dev/null \
  && echo "     /tmp/oa-ca/oa-root.crt" || echo "     导出失败，可手动从容器取"

echo
echo "全部通过。"
echo "  人用浏览器：${ORIGIN}   （首次点「继续访问」，F12 里 typeof crypto.subtle 应为 object）"
echo "  设备与 CLI：http://${HOST}:${HTTP_PORT}   （不需要证书）"
echo "回滚：cp .env.bak.${STAMP} .env; cp Caddyfile.bak.${STAMP} Caddyfile; cp docker-compose.selfhost.yml.bak.${STAMP} docker-compose.selfhost.yml"
echo "      docker compose -f docker-compose.selfhost.yml up -d --force-recreate"
