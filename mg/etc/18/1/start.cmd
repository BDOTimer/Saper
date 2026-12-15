@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if not errorlevel 1 (
  node "%~dp0server.mjs" %*
  goto :end
)
where py >nul 2>nul
if not errorlevel 1 (
  py -3 "%~dp0server.py" %*
  goto :end
)
where python >nul 2>nul
if not errorlevel 1 (
  python "%~dp0server.py" %*
  goto :end
)
echo Node.js or Python was not found. Install one of them to run the local server.
pause
:end
