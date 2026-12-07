@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required but was not found in PATH.
  echo Install Node.js, then run this file again.
  pause
  exit /b 1
)
node "%~dp0serve.mjs"
if errorlevel 1 pause
