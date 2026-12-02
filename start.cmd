@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js before starting Cosmic Wish.
  pause
  exit /b 1
)
node launch.js
pause
