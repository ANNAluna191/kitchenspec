@echo off
cd /d "%~dp0"

if not exist "%~dp0install.ps1" (
  echo [KitchenSpec] install.ps1 not found next to this file.
  echo Folder: %~dp0
  echo.
  pause
  exit /b 1
)

echo [KitchenSpec] Installing...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
set "RC=%ERRORLEVEL%"

echo.
if not "%RC%"=="0" (
  echo [KitchenSpec] Installation failed with code %RC%.
) else (
  echo [KitchenSpec] Installation complete.
)
echo.
pause
