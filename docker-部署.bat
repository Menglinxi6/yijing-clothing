@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ================================
echo   衣境 · Docker 自动部署
echo ================================
echo.

where docker >nul 2>nul
if errorlevel 1 (
  echo [错误] 未安装 Docker Desktop，请先安装：
  echo https://www.docker.com/products/docker-desktop/
  pause
  exit /b 1
)

echo 正在构建并启动（首次可能较慢）...
docker compose up -d --build
if errorlevel 1 (
  echo [错误] 部署失败
  pause
  exit /b 1
)

echo.
echo 部署成功！
echo 访问地址: http://127.0.0.1:3000
echo.
echo 常用命令:
echo   查看日志: docker compose logs -f app
echo   停止服务: docker compose down
echo.
pause
