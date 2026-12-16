#!/usr/bin/env bash
# 删掉工作区里残留的匿名「访客」（user-<13位毫秒>-xxxx 这种客户端自造 id）
# 用法：sudo bash /tmp/del-guest.sh
set -euo pipefail

DIR="/home/callfans/openagents/src/workspace"
cd "$DIR"

PSQL="sudo docker compose -f docker-compose.selfhost.yml exec -T db psql -U postgres -d openagents_workspace"

echo "==> 删除前：users"
$PSQL -c "SELECT id, email, display_name FROM users WHERE email ~ '^user-[0-9]{10,}-' OR display_name = '访客';"
echo "==> 删除前：collaborators"
$PSQL -c "SELECT email, display_name FROM workspace_collaborators WHERE email ~ '^user-[0-9]{10,}-';"

echo "==> 删除"
$PSQL -c "DELETE FROM users WHERE email ~ '^user-[0-9]{10,}-' OR display_name = '访客';"
$PSQL -c "DELETE FROM workspace_collaborators WHERE email ~ '^user-[0-9]{10,}-';"
$PSQL -c "DELETE FROM channel_human_members WHERE user_email ~ '^user-[0-9]{10,}-';"

echo "==> 删除后（应为空）"
$PSQL -c "SELECT id, email, display_name FROM users WHERE email ~ '^user-[0-9]{10,}-' OR display_name = '访客';"
$PSQL -c "SELECT email, display_name FROM workspace_collaborators WHERE email ~ '^user-[0-9]{10,}-';"

echo "==> 现有成员"
$PSQL -c "SELECT u.email, u.display_name, m.role FROM workspace_memberships m JOIN users u ON u.id = m.user_id;"
