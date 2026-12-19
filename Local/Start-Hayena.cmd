@echo off
setlocal
cd /d "%~dp0"
node -e "fetch('http://127.0.0.1:4197/',{signal:AbortSignal.timeout(2000)}).then(r=>r.text()).then(t=>process.exit(t.includes('Hayena')?0:1)).catch(()=>process.exit(1))"
if not errorlevel 1 (
  start "" "http://127.0.0.1:4197/#dashboard"
  exit /b 0
)
if not exist node_modules\multer (
  call npm.cmd ci --no-fund --no-audit
  if errorlevel 1 goto fail
)
node local.cjs && node schema.cjs && node bootstrap.cjs
if errorlevel 1 goto fail
set PORT=4197
start "" /b node -e "const t=setInterval(async()=>{try{const res=await fetch('http://127.0.0.1:4197/');if(res.ok){clearInterval(t);require('child_process').exec('start http://127.0.0.1:4197/#dashboard');process.exit(0)}}catch{}},500);setTimeout(()=>process.exit(1),20000)"
node server.cjs
if not errorlevel 1 exit /b 0
:fail
pause

