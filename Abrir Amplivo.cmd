@echo off
title Amplivo - deixe esta janela aberta
cd /d "%~dp0"
start "" /min powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 60;$i++){try{Invoke-WebRequest http://localhost:5173 -UseBasicParsing -TimeoutSec 2 | Out-Null; Start-Process http://localhost:5173; break}catch{Start-Sleep 1}}"
call npm run local
pause
