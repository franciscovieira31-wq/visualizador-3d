@echo off
chcp 65001 >nul
echo Instalando o Visualizador 3D...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalador\instalar.ps1"
echo.
pause
