@echo off
setlocal EnableExtensions
title STAR 90 - WhatsApp da Momento
cd /d "%~dp0" || goto erro
if not exist painel.mjs goto extrair
if not exist compose.yaml goto extrair
set "PATH=%SystemRoot%\System32;%SystemRoot%\System32\WindowsPowerShell\v1.0;%ProgramFiles%\Docker\Docker\resources\bin;%LOCALAPPDATA%\Docker\Docker\resources\bin;%PATH%"
set "DOCKER_HOST="
set "DOCKER_CONTEXT="
echo STAR 90 - WhatsApp local para testes. Nenhum plano pago sera contratado.
echo O painel usa um tunel Cloudflare e encaminha mensagens ao CRM da Momento apos o pareamento.
docker.exe compose version >nul 2>&1 && goto iniciar
where.exe winget.exe >nul 2>&1 || goto winget
echo Confira se sua empresa pode usar o Docker Desktop gratuitamente.
echo https://www.docker.com/pricing/
choice /c SN /n /m "Confirma que pode usar gratis e deseja instalar o Docker Desktop? [S/N] "
if errorlevel 2 exit /b 1
winget.exe install --id Docker.DockerDesktop --exact --source winget --interactive
if errorlevel 1 goto erro
:iniciar
docker.exe --context desktop-linux info >nul 2>&1 && goto pronto
set "app=%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
if not exist "%app%" set "app=%LOCALAPPDATA%\Docker\Docker\Docker Desktop.exe"
if not exist "%app%" goto erro
start "" "%app%"
echo Conclua as etapas do Docker Desktop. Se precisar reiniciar, abra iniciar.cmd novamente.
set /a tentativas=60
:aguarde
timeout /t 5 /nobreak >nul
docker.exe --context desktop-linux info >nul 2>&1 && goto pronto
set /a tentativas-=1
if %tentativas% GTR 0 goto aguarde
goto erro
:pronto
set "DOCKER_CONTEXT=desktop-linux"
docker.exe compose -f compose.yaml config -q || goto erro
docker.exe compose -f compose.yaml up -d --wait --wait-timeout 300 || goto erro
start "" http://127.0.0.1:8731/
echo Endereco para OPENWA_GATEWAY_URL no Render
docker.exe compose -f compose.yaml logs --tail 60 tunnel | findstr /i "https://.*trycloudflare.com"
echo Se estiver vazio, aguarde alguns segundos e execute novamente.
pause
exit /b 0
:extrair
echo Extraia todos os arquivos do ZIP antes de iniciar.
goto fim
:winget
echo Atualize o Instalador de Aplicativo da Microsoft Store para habilitar o WinGet.
goto fim
:erro
echo Confira se o Docker Desktop esta aberto no modo Linux e se o WSL 2 esta atualizado.
echo Se o Windows pedir para reiniciar, salve seu trabalho e abra iniciar.cmd apos o reinicio.
:fim
pause
exit /b 1
