#!/bin/bash
# 一键修复 yijing.bond 的域名反代 + HTTPS 证书
# 在服务器 root 下执行：bash /root/yijing-clothing/deploy/fix-domain.sh
set -euo pipefail

DOMAIN="${1:-yijing.bond}"
APP_DIR="/root/yijing-clothing"
NODE_PORT="${PORT:-3000}"
CONF_SRC="$APP_DIR/deploy/nginx-yijing.conf"
CONF_DST="/etc/nginx/sites-available/yijing"
ENABLED="/etc/nginx/sites-enabled/yijing"
CERT_DIR="/etc/letsencrypt/live/$DOMAIN"
LOG="/root/yijing-domain-fix.log"

log() { echo "[$(date '+%F %T')] $*" | tee -a "$LOG"; }

if [ "$(id -u)" -ne 0 ]; then
  echo "请用 root 执行：sudo bash $0"
  exit 1
fi

log "======== 开始修复域名 $DOMAIN ========"
log "本机公网 IP: $(curl -s --max-time 8 ifconfig.me || echo 未知)"
log "解析 IP:"
getent hosts "$DOMAIN" | tee -a "$LOG" || {
  log "错误：域名未解析到本机，请先在 DNS 控制台添加 A 记录"
  exit 1
}

if [ ! -f "$CONF_SRC" ]; then
  log "错误：找不到 $CONF_SRC，请先部署最新代码"
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update -y >>"$LOG" 2>&1
apt-get install -y nginx certbot python3-certbot-nginx curl >>"$LOG" 2>&1

mkdir -p /var/www/certbot

# 先写一个纯 HTTP 站点，让 certbot 能通过 webroot 校验
TMP_CONF="/etc/nginx/sites-available/yijing-http-only"
cat > "$TMP_CONF" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location / {
        proxy_pass http://127.0.0.1:$NODE_PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Connection "";
        client_max_body_size 80m;
        proxy_read_timeout 120s;
    }
}
EOF

ln -sfn "$TMP_CONF" "$ENABLED"
rm -f /etc/nginx/sites-enabled/default
nginx -t >>"$LOG" 2>&1
systemctl enable nginx >>"$LOG" 2>&1
systemctl reload nginx

# 证书不存在时用 webroot 申请；存在则跳过
if [ ! -f "$CERT_DIR/fullchain.pem" ]; then
  log "申请 Let's Encrypt 证书..."
  certbot certonly --webroot -w /var/www/certbot \
    -d "$DOMAIN" --non-interactive --agree-tos \
    --register-unsafely-without-email >>"$LOG" 2>&1
else
  log "证书已存在，跳过申请"
fi

# 写入完整 HTTPS 反代配置（把仓库模板里的域名替换成实际域名）
sed -e "s/your\.domain\.com/${DOMAIN}/g" -e "s/yijing\.bond/${DOMAIN}/g" \
  "$CONF_SRC" > "$CONF_DST"
# 如果本地模板还没修到 3000 端口变量，这里强制替换
sed -i "s/127\.0\.0\.1:3000/127.0.0.1:$NODE_PORT/g" "$CONF_DST"

ln -sfn "$CONF_DST" "$ENABLED"
rm -f "$TMP_CONF"
nginx -t >>"$LOG" 2>&1
systemctl reload nginx

if command -v ufw >/dev/null 2>&1; then
  ufw allow 80/tcp >>"$LOG" 2>&1 || true
  ufw allow 443/tcp >>"$LOG" 2>&1 || true
fi

log "检查本机 API..."
curl -fsS "http://127.0.0.1:$NODE_PORT/api/posts/cities?scope=share" >>"$LOG" 2>&1 || {
  log "错误：Node API 没在本机 $NODE_PORT 响应，请检查 pm2/nohup 是否在运行"
  exit 1
}

log "检查 HTTPS 域名..."
curl -fsS "https://$DOMAIN/api/posts/cities?scope=share" >>"$LOG" 2>&1 || {
  log "错误：HTTPS 域名反代仍失败，查看 tail -n 80 $LOG"
  exit 1
}

log "======== 修复完成：$DOMAIN 已连通前后端 ========"
echo "完成。打开 https://$DOMAIN 验证。详情见 $LOG"
