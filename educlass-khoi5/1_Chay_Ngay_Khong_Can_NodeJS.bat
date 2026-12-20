@echo off
chcp 65001 >nul
title EduClass - Quan ly lop hoc thong minh (Chay ngay khong can Node.js)
cd /d "%~dp0"
echo Dang khoi dong EduClass tren http://localhost:5173 ...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve-standalone.ps1" -Port 5173 -OpenBrowser
