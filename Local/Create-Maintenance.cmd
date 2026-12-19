@echo off
setlocal
cd /d "%~dp0"
if not exist node_modules\multer (
 call npm.cmd ci --no-fund --no-audit
 if errorlevel 1 goto end
)
node local.cjs && node schema.cjs && node bootstrap.cjs
if errorlevel 1 goto end
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0create-maintenance.ps1"
if not errorlevel 1 start "" "Start-Hayena.cmd"
:end
pause

