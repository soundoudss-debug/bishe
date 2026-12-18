@echo off
chcp 65001 >nul
title 音乐花园本地服务
cd /d "%~dp0server"

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未检测到 Node.js，请先到 nodejs.org 安装 LTS 版本，再双击本脚本。
  pause
  exit /b 1
)

if not exist node_modules (
  echo 首次运行，正在安装依赖，可能需要一两分钟，请稍候...
  call npm install
  if errorlevel 1 (
    echo [错误] 依赖安装失败，请检查网络后重新双击本脚本。
    pause
    exit /b 1
  )
)

echo.
echo 正在启动音乐花园本地服务...
echo 启动后请访问：http://127.0.0.1:3000/project/index.html
echo 本窗口会显示运行日志；关闭本窗口或按 Ctrl+C 即停止服务。
echo.

start "" cmd /c "timeout /t 3 /nobreak >nul & start http://127.0.0.1:3000/project/index.html"
node index.js

echo.
echo 服务已停止。
pause
