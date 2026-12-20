#!/usr/bin/env bash
# OpenAgents 自托管升级脚本（幂等，可重复跑）
#
# 做的事：备份数据库 → 备份旧镜像 tag → docker load → 停 backend/frontend
#        → alembic upgrade head → 重建 → 自检 → 失败自动回滚
#
# 用法（root）：
#   sudo bash /tmp/upgrade.sh                       # 用默认包 /tmp/oa-dev-images.tar
#   sudo bash /tmp/upgrade.sh /tmp/oa-dev-images.tar
#   sudo OA_APPLY_COMPOSE=1 bash /tmp/upgrade.sh    # 同时安装 /tmp 下的 compose 与 Caddyfile
#
# 可覆盖环境变量：
#   OA_DIR            源码目录，默认 /home/callfans/openagents/src/workspace
#   OA_BACKUP_DIR     数据库备份目录，默认 /home/callfans/openagents
#   OA_APPLY_COMPOSE  1 = 用 /tmp/docker-compose.selfhost.yml + /tmp/Caddyfile 覆盖基线并重建 caddy
#   OA_WORKSPACE_TOKEN / OA_SLUG   提供后才做带鉴权的 /me 自检，否则跳过
#   OA_SKIP_BACKUP    1 = 跳过 pg_dump（仅在确认不需要回滚数据时使用）
set -euo pipefail

DIR="${OA_DIR:-/home/callfans/openagents/src/workspace}"
BACKUP_DIR="${OA_BACKUP_DIR:-/home/callfans/openagents}"
TAR="${1:-/tmp/oa-dev-images.tar}"
APPLY_COMPOSE="${OA_APPLY_COMPOSE:-0}"
COMPOSE_FILE="docker-compose.selfhost.yml"
STAMP="$(date +%Y%m%d-%H%M%S)"
DB_BACKUP="${BACKUP_DIR}/backup-db-${STAMP}.sql.gz"
HTTPS_PORT="${OA_HTTPS_PORT:-8443}"
HTTP_PORT="${OA_HTTP_PORT:-8088}"
BASE="http://127.0.0.1:${HTTP_PORT}"
SBASE="https://127.0.0.1:${HTTPS_PORT}"

say() { printf '\n==> %s\n' "$*"; }

[ "$(id -u)" -eq 0 ] || { echo "请用 sudo 运行"; exit 1; }
[ -d "$DIR" ] || { echo "源码目录不存在：$DIR"; exit 1; }
[ -f "$TAR" ] || { echo "找不到镜像包：$TAR"; exit 1; }

cd "$DIR"
COMPOSE=(docker compose -f "$COMPOSE_FILE")
[ -f "$COMPOSE_FILE" ] || { echo "缺少 $DIR/$COMPOSE_FILE"; exit 1; }

rollback() {
  echo
  echo "!! 升级未通过，回滚镜像（数据不自动回滚）"
  docker tag openagents-backend:pre-upgrade openagents-backend:latest 2>/dev/null || true
  docker tag openagents-frontend:pre-upgrade openagents-frontend:latest 2>/dev/null || true
  "${COMPOSE[@]}" up -d --force-recreate --no-build backend frontend || true
  echo "   数据回滚命令："
  [ -f "$DB_BACKUP" ] && echo "   zcat ${DB_BACKUP} | docker exec -i openagents-db-1 psql -U postgres -d openagents_workspace"
  exit 1
}

wait_http() { # url 期望码 超时秒（-k：Caddy 用的是本地 CA，自签必须跳过校验）
  local url="$1" want="$2" limit="${3:-90}" i code
  for ((i = 0; i < limit; i += 2)); do
    code=$(curl -sk --max-time 5 -o /dev/null -w '%{http_code}' "$url" 2>/dev/null || true)
    [ "$code" = "$want" ] && return 0
    sleep 2
  done
  return 1
}

# ---------------------------------------------------------------- 1. 备份
say "1. 备份数据库（迁移不可逆，镜像能回滚、数据不能）"
if [ -n "${OA_SKIP_BACKUP:-}" ]; then
  echo "   已按 OA_SKIP_BACKUP 跳过"
else
  mkdir -p "$BACKUP_DIR"
  "${COMPOSE[@]}" exec -T db pg_dump -U postgres openagents_workspace | gzip > "$DB_BACKUP"
  [ -s "$DB_BACKUP" ] || { echo "   备份为空，终止"; exit 1; }
  echo "   备份完成：$(ls -lh "$DB_BACKUP" | awk '{print $5, $9}')"
fi

say "2. 备份旧镜像 tag（回滚用）"
docker tag openagents-backend:latest openagents-backend:pre-upgrade 2>/dev/null || true
docker tag openagents-frontend:latest openagents-frontend:pre-upgrade 2>/dev/null || true

say "3. 配置备份"
cp -n .env ".env.bak.${STAMP}" 2>/dev/null || true
cp -n "$COMPOSE_FILE" "${COMPOSE_FILE}.bak.${STAMP}" 2>/dev/null || true
[ -f Caddyfile ] && cp -n Caddyfile "Caddyfile.bak.${STAMP}" 2>/dev/null || true

if [ "$APPLY_COMPOSE" = "1" ]; then
  say "4. 安装新基线（compose / Caddyfile）"
  for f in docker-compose.selfhost.yml Caddyfile; do
    [ -f "/tmp/$f" ] || { echo "   缺少 /tmp/$f"; exit 1; }
    cp "/tmp/$f" "$f"
  done
  "${COMPOSE[@]}" config >/dev/null || { echo "   compose 不合法，终止（基线可回滚：${COMPOSE_FILE}.bak.${STAMP}）"; exit 1; }
  echo "   已覆盖并通过 docker compose config 校验"
else
  echo "   （未指定 OA_APPLY_COMPOSE=1，沿用现有 compose / Caddyfile）"
fi

say "5. 导入镜像"
docker load -i "$TAR"
docker images --format '   {{.Repository}}:{{.Tag}}  {{.ID}}  {{.Size}}' | grep -E 'openagents-(backend|frontend):latest' || true

say "6. 停 backend / frontend（迁移期间不写库）"
"${COMPOSE[@]}" stop backend frontend || true

say "7. 数据库迁移"
before=$("${COMPOSE[@]}" run --rm --entrypoint alembic backend current 2>/dev/null | tail -1 || true)
echo "   当前：${before:-未知}"
"${COMPOSE[@]}" run --rm --entrypoint alembic backend upgrade head || rollback
after=$("${COMPOSE[@]}" run --rm --entrypoint alembic backend current 2>/dev/null | tail -1 || true)
echo "   迁移后：${after:-未知}"

say "8. 重建容器"
if [ "$APPLY_COMPOSE" = "1" ]; then
  "${COMPOSE[@]}" up -d --force-recreate backend frontend caddy || rollback
else
  "${COMPOSE[@]}" up -d --force-recreate backend frontend || rollback
fi
sleep 3
"${COMPOSE[@]}" ps --format '   {{.Name}}  {{.Status}}'

say "9. 自检"
wait_http "${BASE}/health" 200 90 && echo "   [1/4] HTTP /health 200 ✓" || { echo "   [1/4] HTTP /health 失败 ✗"; rollback; }
wait_http "${SBASE}/" 200 90 && echo "   [2/4] HTTPS 首页 200 ✓" || { echo "   [2/4] HTTPS 首页失败 ✗（看 docker compose logs caddy，或 .env 的 HTTPS_HOST / Caddyfile 的 default_sni）"; rollback; }
# [3/4] 用「容器镜像 ID == 新镜像 ID」判断新版前端是否真的上了线。
# 不再依赖首页 HTML 里是否出现 JS chunk：前端首页可能是重定向壳/客户端渲染，
# 那种情况下抓不到 chunk 会把成功判成失败（曾因此误回滚两次）。
fe_id=$(docker inspect -f '{{.Id}}' openagents-frontend:latest 2>/dev/null || true)
run_id=$("${COMPOSE[@]}" ps -q frontend 2>/dev/null | head -1 | xargs -r docker inspect -f '{{.Image}}' 2>/dev/null || true)
if [ -n "$fe_id" ] && [ "$fe_id" = "$run_id" ]; then
  echo "   [3/4] 前端容器已切到新镜像（${fe_id:7:12}）✓"
else
  echo "   [3/4] 前端容器未使用新镜像（期望 ${fe_id:7:12} / 实际 ${run_id:7:12}）✗"; rollback
fi
# 参考信息，不参与判定
chunk=$(curl -sk "${SBASE}/" | grep -o '/_next/static/chunks/[^"]*\.js' | head -1 || true)
[ -n "$chunk" ] && echo "        首页 chunk：${chunk}" || echo "        （首页未列出 chunk，可能是重定向壳，不影响判定）"

TOKEN="${OA_WORKSPACE_TOKEN:-$(grep -E '^WORKSPACE_TOKEN=' .env 2>/dev/null | cut -d= -f2- || true)}"
SLUG="${OA_SLUG:-}"
if [ -n "$TOKEN" ] && [ -n "$SLUG" ]; then
  me=$(curl -s "${BASE}/v1/workspaces/${SLUG}/me" -H "X-Workspace-Token: ${TOKEN}" || true)
  echo "$me" | grep -q '"email"' && echo "   [4/4] /me ${me} ✓" || { echo "   [4/4] /me 异常：${me} ✗"; rollback; }
else
  echo "   [4/4] 跳过 /me（未提供 OA_WORKSPACE_TOKEN + OA_SLUG）"
fi

say "完成"
echo "   回滚镜像："
echo "     ${COMPOSE[*]} stop backend frontend"
echo "     docker tag openagents-backend:pre-upgrade openagents-backend:latest"
echo "     docker tag openagents-frontend:pre-upgrade openagents-frontend:latest"
echo "     ${COMPOSE[*]} up -d --force-recreate --no-build backend frontend"
[ -f "$DB_BACKUP" ] && echo "   回滚数据： zcat ${DB_BACKUP} | docker exec -i openagents-db-1 psql -U postgres -d openagents_workspace"
