@echo off
setlocal
cd /d "%~dp0"
set "NODE_PATH=%USERPROFILE%\Documents\Codex\MongoDB-Local\node_modules"
node local.cjs stop
if errorlevel 1 pause
