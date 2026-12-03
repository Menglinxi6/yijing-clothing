#!/bin/bash
# 在阿里云 ECS 上执行（需已有域名解析到本机公网 IP）
# 用法：
#   bash setup-https.sh your.domain.com
set -e

DOMAIN="${1:-}"
if [ -z "$DOMAIN" ] || [ "$DOMAIN" = "your.domain.com" ]; then
  echo "用法: bash setup-https.sh 你的域名"
  echo "例:   bash setup-https.sh yijing.example.com"
  exit 1
fi

echo "==> 域名: $DOMAIN"
echo "==> 请确认已把 A 记录解析到本机公网 IP（当前: $(curl -s ifconfig.me || echo 未知)）"
read -r -p "已解析好？输入 y 继续: " ok
if [ "$ok" != "y" ] && [ "$ok" != "Y" ]; then
  echo "先去域名控制台加 A 记录再跑本脚本"
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y nginx certbot python3-certbot-nginx

mkdir -p /var/www/certbot
CONF_SRC="$(cd "$(dirname "$0")" && pwd)/nginx-yijing.conf"
CONF_DST="/etc/nginx/sites-available/yijing"

# 写入站点配置（替换域名）
sed "s/your.domain.com/${DOMAIN}/g" "$CONF_SRC" > "$CONF_DST"

# 先只启用 80 段，方便签发证书（临时去掉未就绪的 443）
TMP_HTTP="/etc/nginx/sites-available/yijing-http-only"
cat > "$TMP_HTTP" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN};

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        client_max_body_size 80m;
    }
}
EOF

ln -sfn "$TMP_HTTP" /etc/nginx/sites-enabled/yijing
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable nginx
systemctl reload nginx

echo "==> 申请 Let's Encrypt 证书..."
certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --redirect

# 用完整 HTTPS 配置覆盖（certbot 通常已改好；再保证反代正确）
sed "s/your.domain.com/${DOMAIN}/g" "$CONF_SRC" > "$CONF_DST"
ln -sfn "$CONF_DST" /etc/nginx/sites-enabled/yijing
rm -f /etc/nginx/sites-enabled/yijing-http-only
nginx -t
systemctl reload nginx

# 开放防火墙（若用 ufw）
if command -v ufw >/dev/null 2>&1; then
  ufw allow 80/tcp || true
  ufw allow 443/tcp || true
fi

echo ""
echo "======== 完成 ========"
echo "请用 https://${DOMAIN} 打开网站"
echo "阿里云安全组务必放行: 80、443"
echo "Node 仍监听 127.0.0.1:3000（由 Nginx 反代），不要再用 :3000 给用户访问"
echo "======================"
