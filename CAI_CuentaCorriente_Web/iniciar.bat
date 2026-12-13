@echo off
REM Inicia el Sistema de Cuenta Corriente (version web) y abre el navegador.
REM Para detenerlo, cierre esta ventana o presione Ctrl + C.
cd /d "%~dp0"
title CAI Futuro Activo - Cuenta Corriente
start "" http://localhost:3000
node server.js
pause
