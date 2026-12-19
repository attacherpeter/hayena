@echo off
setlocal
cd /d "%~dp0"
set "NODE_PATH=%USERPROFILE%\Documents\Codex\MongoDB-Local\node_modules"
node local.cjs && node schema.cjs && node demo.cjs
if errorlevel 1 pause
