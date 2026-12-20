@echo off
chcp 65001 >nul
title EduClass - Moi truong phat trien Vite + React + Tailwind v4
cd /d "%~dp0"

where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
  echo [!] May tinh chua cai dat Node.js LTS.
  echo Ban co the:
  echo   1. Mo file "1_Chay_Ngay_Khong_Can_NodeJS.bat" de chay ngay lap tuc, HOAC
  echo   2. Chay lenh: winget install OpenJS.NodeJS.LTS
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Dang cai dat thu vien npm lan dau...
  call npm install
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\sync-standalone.ps1"
call npm run dev
pause
