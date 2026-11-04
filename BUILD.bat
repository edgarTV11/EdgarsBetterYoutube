@echo off
cd /d "%~dp0"
set NODEVER=22.12.0
set "NODEDIR=%~dp0tools\node-v%NODEVER%-win-x64"

if not exist "%NODEDIR%\node.exe" (
  echo Lade portables Node.js ^(keine Installation noetig^) ...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; New-Item -ItemType Directory -Force tools | Out-Null; Invoke-WebRequest 'https://nodejs.org/dist/v%NODEVER%/node-v%NODEVER%-win-x64.zip' -OutFile 'tools\node.zip'; Expand-Archive 'tools\node.zip' -DestinationPath 'tools' -Force; Remove-Item 'tools\node.zip'" || goto err
)

set "PATH=%NODEDIR%;%PATH%"
call npm install || goto err
call npm run fetch || goto err
call npm run dist || goto err
echo.
echo FERTIG! Der Installer liegt im Ordner "dist".
explorer dist
pause
exit /b 0

:err
echo.
echo FEHLER - siehe Meldungen oben.
pause
exit /b 1
