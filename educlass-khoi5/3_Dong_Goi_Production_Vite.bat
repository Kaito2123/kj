@echo off
chcp 65001 >nul
title EduClass - Dong goi ban Production (dist)
cd /d "%~dp0"

where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
  echo [!] Can cai dat Node.js LTS de build thu muc dist:
  echo     winget install OpenJS.NodeJS.LTS
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Dang cai dat thu vien npm...
  call npm install
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\sync-standalone.ps1"
call npm run build
echo.
echo [OK] Da dong goi ban Production tai thu muc: "%~dp0dist"
pause
