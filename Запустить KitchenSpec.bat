@echo off
setlocal
set "INSTALLED=%LOCALAPPDATA%\Programs\KitchenSpec\index.html"
if exist "%INSTALLED%" (
  start "" "%INSTALLED%"
  exit /b 0
)

set "INDEX=%~dp0app\index.html"
if not exist "%INDEX%" (
  echo [KitchenSpec] Application is not installed.
  echo Run "Установить KitchenSpec.bat" first.
  echo Folder: %~dp0
  echo.
  pause
  exit /b 1
)

start "" "%INDEX%"
endlocal
