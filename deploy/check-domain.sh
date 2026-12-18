#!/bin/bash
# 在服务器或任意能访问该域名的机器上运行：bash deploy/check-domain.sh [域名]
set -e
DOMAIN="${1:-yijing.bond}"
BASE="https://${DOMAIN}"

echo "==> 检查域名: $DOMAIN"

echo "-- DNS 解析 --"
getent hosts "$DOMAIN" || { echo "DNS 未解析，请检查 A 记录"; exit 1; }

echo "-- 首页 --"
curl -sS -o /dev/null -w "HTTP %{http_code}  %{url_effective}\n" -L "$BASE/"

echo "-- 前端 JS --"
curl -sS -o /dev/null -w "HTTP %{http_code}  %{content_type}\n" "$BASE/js/common.js"

echo "-- 后端 API（应返回 JSON code）--"
curl -sS -i "$BASE/api/posts/cities?scope=share" | sed -n '1,12p'

echo ""
echo "若首页和 JS 都是 200，且 /api 返回 JSON，则前后端已通过 $DOMAIN 连通。"
