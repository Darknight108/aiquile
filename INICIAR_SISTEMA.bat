@echo off
title Portal Turistico y Cultural de Aiquile
cd /d "%~dp0"
echo ============================================================
echo   VISITA AIQUILE - PORTAL TURISTICO Y CULTURAL (SEMINARIO 1)
echo ============================================================
echo.

set "NODE_CMD=node"
if exist "%~dp0runtime\node.exe" (
  set "NODE_CMD=%~dp0runtime\node.exe"
)

echo Iniciando servidor web local en http://localhost:3000 ...
echo Para detener el sistema, cierra esta ventana o presiona Ctrl+C.
echo.
start "" cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:3000"
"%NODE_CMD%" server.js
pause
