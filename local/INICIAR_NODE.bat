@echo off
cd /d "%~dp0"
node -e "if(Number(process.versions.node.split('.')[0])<24)process.exit(1)" >nul 2>nul
if errorlevel 1 (
 echo Se requiere Node.js 24 o posterior para iniciar PMIS.
 pause
 exit /b 1
)
set HOST=127.0.0.1
start "Servidor PMIS" cmd /k node server.mjs
timeout /t 2 /nobreak >nul
start http://localhost:3000
