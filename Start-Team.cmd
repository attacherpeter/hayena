@echo off
setlocal
cd /d "%~dp0Local"
if not defined MONGOD_BIN for /d %%D in ("%ProgramFiles%\MongoDB\Server\*") do if exist "%%D\bin\mongod.exe" set "MONGOD_BIN=%%D\bin\mongod.exe"
call Start-Hayena.cmd
