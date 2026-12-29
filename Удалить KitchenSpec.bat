@echo off
setlocal
set "U=%LOCALAPPDATA%\Programs\KitchenSpec\uninstall.ps1"

if not exist "%U%" (
  echo [KitchenSpec] Application is not installed.
  echo.
  pause
  exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%U%"
echo.
echo [KitchenSpec] Removed from this computer.
echo.
pause
endlocal
