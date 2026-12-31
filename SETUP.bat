@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Yeek - Install

set "INSTALLER="
for /f "delims=" %%F in ('dir /b /a-d /o-d "%~dp0release\Yeek-Setup-*.exe" 2^>nul') do (
  set "INSTALLER=%~dp0release\%%F"
  goto launch_installer
)
echo.
echo [ERROR] Yeek's Windows installer is missing.
echo Expected an installer matching: "%~dp0release\Yeek-Setup-*.exe"
echo Build the installer first by running BUILD.bat.
pause
exit /b 1

:launch_installer
echo Starting the Yeek installer:
echo "%INSTALLER%"
start "" "%INSTALLER%"
if errorlevel 1 (
  echo.
  echo [ERROR] Windows could not start the installer.
  pause
  exit /b 1
)
exit /b 0
