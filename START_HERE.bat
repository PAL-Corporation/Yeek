@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Yeek - Local Development
echo.
echo Preparing Yeek and checking required tools...
call "%~dp0SETUP.bat"
if errorlevel 1 goto fail
echo.
echo Starting Yeek development mode...
call npm run dev
if errorlevel 1 goto fail
exit /b 0
:fail
echo.
echo Yeek could not start. Read the error above.
pause
exit /b 1
