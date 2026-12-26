@echo off
rem Double-click to start SlaveDriver. The console window closes right away.
cd /d "%~dp0"
rem Install the packages on the first start, and again after a git pull that changed them.
call node scripts\ensure-install.mjs || (pause & exit /b 1)
rem Rebuild from src/ every start (takes well under a second) so a git pull is always picked up.
call node scripts\build.mjs || (pause & exit /b 1)
set ELECTRON_RUN_AS_NODE=
start "" "node_modules\electron\dist\electron.exe" . %*
