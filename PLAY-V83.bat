@echo off
setlocal
cd /d "%~dp0"
if not exist "BloomGarden.cjs" (
 echo Missing BloomGarden.cjs - use Extract All on the ZIP.
 pause
 exit /b 1
)
set "NODE=node"
if exist "node - Copy.exe" set "NODE=node - Copy.exe"
if exist "runtime\node.exe" set "NODE=runtime\node.exe"
if exist "node.exe" set "NODE=node.exe"
"%NODE%" -e "console.log(process.version);process.exit(Number(process.versions.node.split('.')[0])>=20?0:1)"
if errorlevel 1 (
 echo Place node.exe 20+ next to PLAY-V83.bat
 pause
 exit /b 1
)
"%NODE%" "BloomGarden.cjs"
if errorlevel 1 pause
