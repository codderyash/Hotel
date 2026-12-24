@echo off
setlocal
title ScanServe Local Server - Scan. Order. Enjoy.
cd /d "%~dp0"

echo ============================================================
echo   ScanServe - Offline-First Smart Restaurant Ordering System
echo   Starting local LAN server...
echo ============================================================

if not exist "backend\venv\Scripts\python.exe" (
    echo [ERROR] Virtual environment not found. Please run setup.bat first.
    pause
    exit /b 1
)

if not exist "backend\.env" (
    copy "backend\.env.example" "backend\.env" >nul
)

rem Auto-start local MySQL 8.4 if port 3306 is not already listening
netstat -ano | findstr ":3306 " | findstr "LISTENING" >nul 2>&1
if errorlevel 1 (
    if exist "mysql_local.ini" (
        if exist "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqld.exe" (
            echo Starting local MySQL 8.4 database...
            start "ScanServe MySQL" /MIN "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqld.exe" --defaults-file="%~dp0mysql_local.ini"
            timeout /t 3 /nobreak >nul
        )
    )
)

echo.
echo Detecting local Wi-Fi IP address:
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4 Address"') do (
    set "LANIP=%%a"
    goto :found_ip
)
:found_ip
if defined LANIP (
    set "LANIP=%LANIP: =%"
    echo   Customer Menu : http://%LANIP%:8000/menu?table=1
    echo   Kitchen KDS   : http://%LANIP%:8000/kitchen
    echo   Admin Panel   : http://%LANIP%:8000/admin
    echo   API Docs      : http://%LANIP%:8000/docs
)
echo   Localhost     : http://localhost:8000
echo.
echo Press Ctrl+C to stop the ScanServe server.
echo ============================================================
echo.

pushd backend
venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
popd
pause
