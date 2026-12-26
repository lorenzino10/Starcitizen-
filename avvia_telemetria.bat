@echo off
setlocal EnableDelayedExpansion
title NAVCOM - PONTE TELEMETRIA
cd /d "%~dp0"

rem  Uso:  avvia_telemetria.bat            -> TUTTO: PC + telefono/tablet sul Wi-Fi di casa + tasti comando
rem        avvia_telemetria.bat solopc     -> solo questo PC (niente telefono)
rem        avvia_telemetria.bat senzatasti -> niente tasti comando (solo lettura)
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

set "LAN=--lan"
set "CMD=--comandi"
set "PROVA="
for %%A in (%*) do (
    if /i "%%~A"=="solopc" set "LAN="
    if /i "%%~A"=="senzatasti" set "CMD="
    if /i "%%~A"=="prova" set "PROVA=--prova"
)
set "OPZ=%LAN% %CMD% %PROVA%"
cd telemetria
"..\.venv\Scripts\python.exe" -m navcom_tm %OPZ%
goto :eof

:fail
echo [ERRORE] Installazione non riuscita. Controlla la connessione e riprova.
pause
exit /b 1
