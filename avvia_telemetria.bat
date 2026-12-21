@echo off
setlocal
title NAVCOM - PONTE TELEMETRIA
cd /d "%~dp0"

rem  Uso:  avvia_telemetria.bat            -> solo questo PC
rem        avvia_telemetria.bat telefono   -> anche il telefono sul Wi-Fi di casa (codice Google Authenticator)
rem        avvia_telemetria.bat prova      -> dati finti dal simulatore, senza il gioco

set "PY="
py -3.12 --version >nul 2>&1 && set "PY=py -3.12"
if not defined PY (
    python --version 2>nul | findstr /r "3\.1[2-9]" >nul && set "PY=python"
)
if not defined PY (
    echo [ERRORE] Python 3.12 non trovato. Installalo da https://www.python.org/downloads/
    pause
    exit /b 1
)
if not exist ".venv\Scripts\python.exe" (
    echo Creo l'ambiente virtuale...
    %PY% -m venv .venv || goto :fail
)
fc /b requirements.txt ".venv\requirements.installed" >nul 2>&1
if errorlevel 1 (
    echo Installo le dipendenze...
    ".venv\Scripts\python.exe" -m pip install --upgrade pip >nul
    ".venv\Scripts\python.exe" -m pip install -r requirements.txt || goto :fail
    copy /y requirements.txt ".venv\requirements.installed" >nul
)

set "OPZ="
if /i "%~1"=="telefono" set "OPZ=--lan"
if /i "%~1"=="prova" set "OPZ=--prova"
start "" /b cmd /c "ping -n 4 127.0.0.1 >nul & start http://127.0.0.1:8765/"
cd telemetria
"..\.venv\Scripts\python.exe" -m navcom_tm %OPZ%
goto :eof

:fail
echo [ERRORE] Installazione non riuscita. Controlla la connessione e riprova.
pause
exit /b 1
