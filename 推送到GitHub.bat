@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ================================
echo   衣境 · 推送到 GitHub
echo ================================
echo.
echo 请先在网页创建空仓库：
echo   https://github.com/new
echo   名称填：yijing-clothing
echo   不要勾选 README
echo.
set /p REPO=粘贴你的仓库地址（例如 https://github.com/张三/yijing-clothing.git）: 

if "%REPO%"=="" (
  echo 未填写地址，已取消
  pause
  exit /b 1
)

git remote remove origin 2>nul
git remote add origin %REPO%
git branch -M main
echo.
echo 正在推送...
git push -u origin main
if errorlevel 1 (
  echo.
  echo 推送失败。常见原因：
  echo 1. 还没登录 GitHub（会弹出浏览器/让你输入 Token）
  echo 2. 仓库地址写错
  echo 3. 仓库不是空的
  pause
  exit /b 1
)

echo.
echo 推送成功！下一步打开「公网自动部署说明.txt」做 Render。
echo.
pause
