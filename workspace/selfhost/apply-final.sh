#!/usr/bin/env bash
# 一次收尾：后端身份归属(ownerctx) + 前端去桌面端入口(nodesktop) + 站内外链指回本机
# 用法：sudo bash /tmp/apply-final.sh [/tmp/oa-backend-ownerctx.tar] [/tmp/oa-frontend-nodesktop.tar]
set -euo pipefail

BTAR="${1:-/tmp/oa-backend-ownerctx.tar}"
FTAR="${2:-/tmp/oa-frontend-nodesktop.tar}"
DIR="/home/callfans/openagents/src/workspace"
BASE="http://127.0.0.1:8088"
HOSTPORT="172.25.0.30"
NEW_BUILD="p97Uq__nzyiX1fpSxZtUb"
TOKEN="oBfweVGdiYUD40MOVSaxCT9_9GkXjeVgLOYWeIQh6Fs"
WS="85a39a2d-dff4-4f86-9015-01ffbf9fbdc5"
SLUG="445b9b0d"
OWNER_EMAIL="owner@local"
OWNER_NAME="${LOCAL_OWNER_NAME:-callfans poc}"

cd "$DIR"
[ -f "$BTAR" ] || { echo "找不到后端镜像包：$BTAR"; exit 1; }
[ -f "$FTAR" ] || { echo "找不到前端镜像包：$FTAR"; exit 1; }

STAMP=$(date +%Y%m%d-%H%M%S)

echo "==> 备份 compose / .env"
cp -n docker-compose.selfhost.yml "docker-compose.selfhost.yml.bak.${STAMP}" || true
cp -n .env ".env.bak.${STAMP}" || true

echo "==> .env 里的 owner 显示名统一为 LOCAL_OWNER_NAME"
if grep -q '^LOCAL_OWNER_NAME=' .env; then
  sed -i "s|^LOCAL_OWNER_NAME=.*|LOCAL_OWNER_NAME=${OWNER_NAME}|" .env
else
  printf 'LOCAL_OWNER_NAME=%s\n' "$OWNER_NAME" >> .env
fi
grep -n '^LOCAL_OWNER' .env || true

if grep -q 'HUB_PUBLIC_BASE' docker-compose.selfhost.yml; then
  echo "==> compose 已有外链变量，跳过"
else
  echo "==> compose 补外链变量"
  sed -i '/LOCAL_OWNER_NAME: \${LOCAL_OWNER_NAME}/a\      FRONTEND_BASE_URL: ${PUBLIC_URL}\n      HUB_PUBLIC_BASE: ${PUBLIC_URL}\n      PUBLIC_API_BASE: ${PUBLIC_URL}' docker-compose.selfhost.yml
  grep -n 'PUBLIC_BASE\|FRONTEND_BASE_URL' docker-compose.selfhost.yml || true
fi

for svc in backend frontend; do
  if docker image inspect "openagents-${svc}:latest" >/dev/null 2>&1; then
    echo "==> 备份 openagents-${svc}:latest -> before-final-${STAMP}"
    docker tag "openagents-${svc}:latest" "openagents-${svc}:before-final-${STAMP}"
  fi
done

echo "==> 导入镜像（backend + frontend）"
docker load -i "$BTAR"
docker load -i "$FTAR"

echo "==> 重建 backend + frontend"
docker compose -f docker-compose.selfhost.yml up -d --no-deps --force-recreate backend frontend

echo "==> 等待后端就绪"
ok=0
for i in $(seq 1 60); do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/health" || true)
  if [ "$code" = "200" ]; then ok=1; break; fi
  sleep 2
done
[ "$ok" = "1" ] && echo "health 200" || echo "!! health 未就绪，最后状态：${code:-none}"

echo
echo "==> 清理历史「访客」账号（匿名 user-* 用户，含其成员行/会话）"
docker compose -f docker-compose.selfhost.yml exec -T db psql -U postgres -d openagents_workspace -v ON_ERROR_STOP=1 <<SQL
\echo '删除前：'
SELECT id, email, display_name FROM users WHERE email ~ '^user-[0-9]{10,}-' OR display_name = '访客';
DELETE FROM users WHERE email ~ '^user-[0-9]{10,}-' OR display_name = '访客';
DELETE FROM workspace_collaborators WHERE email ~ '^user-[0-9]{10,}-';
DELETE FROM channel_human_members WHERE user_email ~ '^user-[0-9]{10,}-';
\echo '删除后（应为空）：'
SELECT id, email, display_name FROM users WHERE email ~ '^user-[0-9]{10,}-' OR display_name = '访客';
\echo '工作区现有成员：'
SELECT u.email, u.display_name, m.role FROM workspace_memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = '${WS}';
SQL

echo
echo "==> 自检 1：前端是否为新构建（期望 BUILD_ID ${NEW_BUILD}）"
bcode=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/_next/static/${NEW_BUILD}/_buildManifest.js" || true)
[ "$bcode" = "200" ] && echo "新前端已生效 ✓" || echo "!! 前端仍是旧镜像（${bcode}），检查 docker load / 容器是否重建"

echo
echo "==> 自检 2：/me 身份"
curl -s -H "X-Workspace-Token: $TOKEN" "$BASE/v1/workspaces/$WS/me" | head -c 300
echo
echo
echo "==> 自检 3：MCP 地址应指向本机"
curl -s -H "X-Workspace-Token: $TOKEN" "$BASE/v1/account/hub-credentials" | head -c 300
echo
echo
echo "==> 自检 4：新建邀请，链接应指向本机"
resp=$(curl -s -X POST -H "X-Workspace-Token: $TOKEN" -H 'Content-Type: application/json' \
  -d '{"email":"probe@example.invalid","role":"member"}' "$BASE/v1/workspaces/$WS/invites")
echo "$resp" | head -c 300
echo
if echo "$resp" | grep -q "$HOSTPORT"; then
  echo "邀请链接指向本机 ✓"
else
  echo "!! 邀请链接仍指向官方域名，检查 FRONTEND_BASE_URL 是否生效"
fi
iid=$(echo "$resp" | sed -n 's/.*"inviteId":"\([^"]*\)".*/\1/p')
if [ -n "${iid:-}" ]; then
  curl -s -X DELETE -H "X-Workspace-Token: $TOKEN" "$BASE/v1/workspaces/$WS/invites/$iid" >/dev/null && echo "探针邀请已清理"
fi

echo
echo "==> 自检 5：以 token 调需要「人」的接口（分配给我的议题 / 待我审批）"
icode=$(curl -s -o /tmp/oa_issues.json -w '%{http_code}' -H "X-Workspace-Token: $TOKEN" \
  "$BASE/v1/issues?network=$SLUG&assigned_to_me=true" || true)
[ "$icode" = "200" ] && echo "分配给我的议题 200 ✓（不再要求登录）" || { echo "!! 返回 ${icode}："; head -c 200 /tmp/oa_issues.json; }
acode=$(curl -s -o /dev/null -w '%{http_code}' -H "X-Workspace-Token: $TOKEN" \
  "$BASE/v1/approvals?network=$SLUG&assignee=me" || true)
echo "待我审批：${acode}（200/404 都算通，401/403 才是没认出身份）"

echo
echo "完成。浏览器请强制刷新（Ctrl+Shift+R）查看侧边栏与连接向导。"
echo "回滚："
echo "  docker tag openagents-backend:before-final-${STAMP} openagents-backend:latest"
echo "  docker tag openagents-frontend:before-final-${STAMP} openagents-frontend:latest"
echo "  docker compose -f docker-compose.selfhost.yml up -d --no-deps --force-recreate backend frontend"
