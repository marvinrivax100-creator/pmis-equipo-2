@echo off
cd /d "%~dp0"
docker compose up -d --build
if errorlevel 1 (echo No se pudo iniciar. Abre Docker Desktop e intenta de nuevo. & pause & exit /b 1)
start http://localhost:3000
pause
