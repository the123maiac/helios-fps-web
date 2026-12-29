@echo off
title Helios FPS Web - Multiplayer Server
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js not found on PATH. Install Node.js 18+ from https://nodejs.org
    pause
    exit /b 1
)
set PORT=8080
if not "%~1"=="" set PORT=%~1
echo Starting Helios FPS Web server on port %PORT%...
node "%~dp0server\server.js" --port %PORT%
pause
