@echo off
setlocal
cd /d "%~dp0"

if not exist "server\dist\index.js" goto :build
if not exist "client\dist\index.html" goto :build
goto :start

:build
echo Compilando cliente y servidor...
call npm run build
if errorlevel 1 (
  echo Error al compilar la aplicacion.
  pause
  exit /b 1
)

:start
echo Iniciando Sistema de Inventario Patrimonial QR en el puerto 3000...
echo Consulta local: http://localhost:3000/
call npm start
pause
