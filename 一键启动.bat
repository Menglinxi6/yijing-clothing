@echo off
chcp 65001 >nul
cd /d "%~dp0server"

echo ================================
echo   衣境 · 一键启动
echo ================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未找到 Node.js，请先安装 https://nodejs.org
  pause
  exit /b 1
)

echo [1/3] 安装依赖...
call npm install
if errorlevel 1 (
  echo [错误] npm install 失败
  pause
  exit /b 1
)

echo [2/3] 初始化数据库与迁移...
echo       请确认 phpStudy / MySQL 已开启（root/root）
node init-db.js
if errorlevel 1 (
  echo [错误] 数据库初始化失败，请检查 MySQL 是否启动
  pause
  exit /b 1
)
node migrate-all.js

echo [3/3] 启动服务...
echo.
echo 浏览器打开: http://127.0.0.1:3000
echo 按 Ctrl+C 可停止服务
echo.
node index.js
pause
