@echo off
setlocal
cd /d "%~dp0"
set "VAYU_PORT=%~1"
if "%VAYU_PORT%"=="" set "VAYU_PORT=8793"
where node >nul 2>nul
if not errorlevel 1 (
  node "%~dp0server.mjs" %VAYU_PORT%
  exit /b %errorlevel%
)
where py >nul 2>nul
if not errorlevel 1 (
  py -3 -m http.server %VAYU_PORT% --bind 127.0.0.1
  exit /b %errorlevel%
)
where python >nul 2>nul
if not errorlevel 1 (
  python -m http.server %VAYU_PORT% --bind 127.0.0.1
  exit /b %errorlevel%
)
echo Install Node.js or Python 3 to run the local workbench.
pause
exit /b 1
