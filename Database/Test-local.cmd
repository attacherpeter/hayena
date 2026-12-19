@echo off
setlocal
cd /d "%~dp0"
set "NODE_PATH=%USERPROFILE%\Documents\Codex\MongoDB-Local\node_modules"
node local.cjs && node verify.cjs && node test-transactions.cjs
pause
