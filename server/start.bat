@echo off
chcp 65001 >nul
cd /d %~dp0
echo 正在初始化数据库...
node init-db.js
echo 启动服务 http://127.0.0.1:3000
node index.js
pause
