@echo off
cd /d "%~dp0"
set "NODE=node"
if exist "runtime\node.exe" set "NODE=runtime\node.exe"
if exist "node.exe" set "NODE=node.exe"
"%NODE%" -e "process.exit(Number(process.versions.node.split('.')[0])>=20?0:1)"
if errorlevel 1 (
 echo Copy Node 24 for Windows node.exe next to PLAY.bat
 pause
 exit /b 1
)
start "" /b powershell -NoProfile -Command "Start-Sleep 2; Start-Process 'http://127.0.0.1:9261/'"
"%NODE%" scripts\local.js
pause
