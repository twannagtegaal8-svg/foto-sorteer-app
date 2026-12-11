@echo off
rem Start de Mapjesmaker Studio (server + worker). Dubbelklik, of laat Windows dit bij het inloggen doen (install-autostart.ps1).
rem Vereist: Node.js 22.18 of nieuwer en ffmpeg (beide in PATH).
cd /d "%~dp0.."
if not exist data mkdir data
echo [%date% %time%] studio start >> data\studio.log
rem Rechtstreeks node (niet via npm): zo stopt Ctrl+C het hoofdproces en daarmee server en worker netjes.
node --env-file-if-exists=studio.env src\start.ts >> data\studio.log 2>&1
