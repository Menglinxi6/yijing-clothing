#!/bin/sh
set -e

echo "等待 MySQL ($DB_HOST:$DB_PORT)..."
i=0
until node -e "
const mysql=require('mysql2/promise');
(async()=>{
  const c=await mysql.createConnection({
    host:process.env.DB_HOST||'mysql',
    port:Number(process.env.DB_PORT||3306),
    user:process.env.DB_USER||'root',
    password:process.env.DB_PASSWORD||'root'
  });
  await c.query('SELECT 1');
  await c.end();
})().catch(e=>{console.error(e.message);process.exit(1)});
" 2>/dev/null; do
  i=$((i+1))
  if [ "$i" -gt 60 ]; then
    echo "MySQL 等待超时"
    exit 1
  fi
  sleep 2
done

echo "初始化数据库..."
node init-db.js
node migrate-all.js

echo "启动衣境服务..."
exec node index.js
