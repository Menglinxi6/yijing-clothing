@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ================================
echo   衣境 · 公网临时分享（别人也能打开）
echo ================================
echo.
echo 说明：本机服务保持运行，通过 Cloudflare 生成公网链接。
echo       适合答辩演示、发给老师同学查看。
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未找到 Node.js
  pause
  exit /b 1
)

echo [1/2] 确认本机 3000 端口服务已启动...
powershell -NoProfile -Command "try { (Invoke-WebRequest -UseBasicParsing http://127.0.0.1:3000 -TimeoutSec 3).StatusCode } catch { exit 1 }" >nul 2>nul
if errorlevel 1 (
  echo [提示] 还没启动服务。请先另开一个窗口双击「一键启动.bat」
  echo        等出现「衣境服务已启动」后再运行本脚本。
  pause
  exit /b 1
)

echo [2/2] 正在生成公网链接（首次会下载工具，稍等）...
echo.
echo ---------- 请把下面出现的 https://xxxx.trycloudflare.com 发给老师 ----------
echo.
npx --yes cloudflared tunnel --url http://127.0.0.1:3000
pause
