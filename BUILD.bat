@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Build Yeek for Windows
set "YEEK_NODE_HOME=%LOCALAPPDATA%\YeekTools\node"
echo.
echo ========================================
echo       YEEK - WINDOWS RELEASE BUILD
echo ========================================
echo.

where node >nul 2>nul
if errorlevel 1 goto install_node
where npm >nul 2>nul
if errorlevel 1 goto install_node
goto check_version

:install_node
set "YEEK_NODE_HOME=%LOCALAPPDATA%\YeekTools\node"
echo Node.js 22.12 or newer is required. Trying Node.js 22 LTS...
where winget >nul 2>nul
if not errorlevel 1 (
  winget install --id OpenJS.NodeJS.LTS --exact --silent --accept-package-agreements --accept-source-agreements
)
set "PATH=%YEEK_NODE_HOME%;%ProgramFiles%\nodejs;%ProgramFiles(x86)%\nodejs;%PATH%"
goto check_version

:check_version
set "NODE_MAJOR="
set "NODE_MINOR="
for /f "tokens=1,2 delims=." %%A in ('node -p "process.versions.node" 2^>nul') do (
  set "NODE_MAJOR=%%A"
  set "NODE_MINOR=%%B"
)
if not defined NODE_MAJOR goto portable_node
if %NODE_MAJOR% LSS 22 goto portable_node
if %NODE_MAJOR% EQU 22 if %NODE_MINOR% LSS 12 goto portable_node
where npm >nul 2>nul
if errorlevel 1 goto portable_node
call npm.cmd --version
if errorlevel 1 goto portable_node
goto dependencies

:portable_node
echo Downloading the official portable Node.js 22 LTS ZIP...
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $items=Invoke-RestMethod 'https://nodejs.org/dist/index.json'; $release=$items | Where-Object { $_.version -match '^v22\.' -and $_.lts } | Select-Object -First 1; if(-not $release){throw 'Node.js 22 LTS was not found.'}; $name='node-'+$release.version+'-win-x64'; $zip=Join-Path $env:TEMP ($name+'.zip'); $stage=Join-Path $env:TEMP 'YeekNodeStage'; Invoke-WebRequest ('https://nodejs.org/dist/'+$release.version+'/'+$name+'.zip') -OutFile $zip; if(Test-Path $stage){Remove-Item $stage -Recurse -Force}; Expand-Archive -LiteralPath $zip -DestinationPath $stage -Force; New-Item -ItemType Directory -Force -Path '%YEEK_NODE_HOME%' | Out-Null; Copy-Item (Join-Path $stage ($name+'\*')) -Destination '%YEEK_NODE_HOME%' -Recurse -Force; [Environment]::SetEnvironmentVariable('Path','%YEEK_NODE_HOME%;'+[Environment]::GetEnvironmentVariable('Path','User'),'User'); Remove-Item $stage -Recurse -Force; Remove-Item $zip -Force"
if errorlevel 1 goto node_failed
set "PATH=%YEEK_NODE_HOME%;%PATH%"
set "NODE_MAJOR="
set "NODE_MINOR="
for /f "tokens=1,2 delims=." %%A in ('node -p "process.versions.node" 2^>nul') do (
  set "NODE_MAJOR=%%A"
  set "NODE_MINOR=%%B"
)
if not defined NODE_MAJOR goto node_failed
if %NODE_MAJOR% LSS 22 goto node_failed
if %NODE_MAJOR% EQU 22 if %NODE_MINOR% LSS 12 goto node_failed
where npm >nul 2>nul
if errorlevel 1 goto node_failed
call npm.cmd --version
if errorlevel 1 goto node_failed

:dependencies
echo.
echo Installing the locked dependencies and development tools...
call npm.cmd ci --include=dev --no-audit --no-fund
if errorlevel 1 (
  echo.
  echo npm ci failed. Trying npm install to repair the dependency tree...
  call npm.cmd install --include=dev --no-audit --no-fund
)
if errorlevel 1 goto dependency_failed

echo.
echo Running TypeScript checks...
call npm.cmd run typecheck
if errorlevel 1 goto typecheck_failed

echo.
echo Building and packaging the Windows installer...
call npm.cmd run package:win
if errorlevel 1 goto build_failed

echo.
echo Checking that the Windows installer was created...
call node.exe verify-installer.cjs
if errorlevel 1 goto verify_failed

echo.
echo ========================================
echo        YEEK BUILD COMPLETED
echo ========================================
for /f "delims=" %%F in ('dir /b /a-d /o-d "%~dp0release\Yeek-Setup-*.exe" 2^>nul') do (
  set "INSTALLER=%~dp0release\%%F"
  goto show_installer
)
:show_installer
echo Installer: "%INSTALLER%"
echo.
pause
exit /b 0

:node_failed
echo.
echo [ERROR] Node.js 22.12+ or npm is unavailable. Check the network and try again.
goto fail
:dependency_failed
echo.
echo [ERROR] npm could not install or repair dependencies. Review the npm output above.
goto fail
:typecheck_failed
echo.
echo [ERROR] TypeScript found errors. Review the compiler output above.
goto fail
:build_failed
echo.
echo [ERROR] Production build or Windows packaging failed. Review the output above.
goto fail
:verify_failed
echo.
echo [ERROR] The installer file failed verification. Review the output above.
:fail
echo Build stopped with an error.
pause
exit /b 1
