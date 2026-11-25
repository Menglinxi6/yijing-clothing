FROM node:20-alpine

WORKDIR /app

# 先装依赖，利用缓存
COPY server/package.json ./server/package.json
RUN cd server && npm install --omit=dev

# 复制项目（静态页 + 服务端 + sql）
COPY assets ./assets
COPY css ./css
COPY js ./js
COPY pages ./pages
COPY sql ./sql
COPY uploads ./uploads
COPY server ./server
COPY index.html ./index.html

WORKDIR /app/server

ENV PORT=3000
ENV DB_HOST=mysql
ENV DB_PORT=3306
ENV DB_USER=root
ENV DB_PASSWORD=root
ENV DB_NAME=yijing_clothing

EXPOSE 3000

# 入口脚本（保证 Unix 换行，避免 Windows CRLF 导致无法启动）
RUN printf '%s\n' \
  '#!/bin/sh' \
  'set -e' \
  'echo "等待 MySQL ($DB_HOST:$DB_PORT)..."' \
  'i=0' \
  'until node -e "const mysql=require(\"mysql2/promise\");(async()=>{const c=await mysql.createConnection({host:process.env.DB_HOST||\"mysql\",port:Number(process.env.DB_PORT||3306),user:process.env.DB_USER||\"root\",password:process.env.DB_PASSWORD||\"root\"});await c.query(\"SELECT 1\");await c.end();})().catch(e=>{console.error(e.message);process.exit(1)});" ; do' \
  '  i=$((i+1)); if [ "$i" -gt 60 ]; then echo "MySQL 等待超时"; exit 1; fi; sleep 2' \
  'done' \
  'echo "初始化数据库..."; node init-db.js; node migrate-all.js' \
  'echo "启动衣境服务..."; exec node index.js' \
  > /docker-entrypoint.sh && chmod +x /docker-entrypoint.sh

ENTRYPOINT ["/bin/sh", "/docker-entrypoint.sh"]
