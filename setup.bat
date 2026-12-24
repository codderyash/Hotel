@echo off
setlocal EnableDelayedExpansion
title ScanServe - First-Time Setup (Windows 11)
echo ============================================================
echo   ScanServe - Offline-First Smart Restaurant Ordering System
echo   Tagline: Scan. Order. Enjoy.
echo   First-Time Setup Wizard
echo ============================================================
echo.

cd /d "%~dp0"

where python >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python is not installed or not in PATH.
    echo Please install Python 3.12+ from https://www.python.org/downloads/
    echo (Check "Add Python to PATH" during installation.)
    pause
    exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH.
    echo Please install Node.js LTS from https://nodejs.org/
    pause
    exit /b 1
)

echo [1/4] Preparing backend Python virtual environment...
if not exist "backend\venv\Scripts\python.exe" (
    python -m venv backend\venv
    if errorlevel 1 (
        echo [ERROR] Failed to create Python virtual environment.
        pause
        exit /b 1
    )
)

echo [2/4] Installing backend dependencies...
backend\venv\Scripts\python.exe -m pip install --upgrade pip
backend\venv\Scripts\pip.exe install -r backend\requirements.txt
if errorlevel 1 (
    echo [ERROR] Failed to install backend Python dependencies.
    pause
    exit /b 1
)

if not exist "backend\.env" (
    copy "backend\.env.example" "backend\.env" >nul
    echo.
    echo [ACTION REQUIRED] Created backend\.env from .env.example.
    echo Please edit backend\.env and set your MySQL DATABASE_URL and JWT_SECRET_KEY!
)

echo [3/4] Installing frontend packages (internet needed once)...
pushd frontend
call npm install
if errorlevel 1 (
    popd
    echo [ERROR] npm install failed.
    pause
    exit /b 1
)

echo [4/4] Building offline-ready React frontend into frontend\dist...
call npm run build
if errorlevel 1 (
    popd
    echo [ERROR] Frontend build failed.
    pause
    exit /b 1
)
popd

echo.
echo ============================================================
echo   Setup complete!
echo   Next steps:
echo     1. Verify MySQL is running and import database\schema.sql
echo     2. Edit backend\.env with your MySQL password
echo     3. Run start.bat to launch ScanServe on your local Wi-Fi
echo ============================================================
echo.
pause
