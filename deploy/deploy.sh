#!/bin/bash
set -e
APP_DIR="/root/yijing-clothing"
SERVER_DIR="$APP_DIR/server"
LOG="/root/yijing-deploy.log"
ENV_FILE="/root/yijing.env"

{
  echo "======== $(date '+%Y-%m-%d %H:%M:%S') deploy start ========"
  cd "$APP_DIR"
  git fetch origin main
  git reset --hard origin/main

  cd "$SERVER_DIR"
  npm install --omit=dev

  if [ -f "$ENV_FILE" ]; then
    set -a
    # shellcheck disable=SC1090
    source "$ENV_FILE"
    set +a
  fi

  export NODE_ENV="${NODE_ENV:-production}"
  export PORT="${PORT:-3000}"

  pkill -f "node index.js" || true
  sleep 1
  node init-db.js || true
  node migrate-all.js || true
  nohup node index.js > /root/yijing.log 2>&1 &
  sleep 1
  echo "deploy ok: http://$(curl -s ifconfig.me 2>/dev/null || echo 'SERVER_IP'):${PORT}"
  echo "======== deploy end ========"
} >> "$LOG" 2>&1
