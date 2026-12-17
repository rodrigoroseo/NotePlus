@echo off
title Note+ - Inicializador
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Abrir-Note+.ps1" -Interactive
if errorlevel 1 (
  echo.
  echo O Note+ nao abriu. Detalhes em inicializador.log
  pause
)
