@echo off
cd /d "%~dp0"
docker compose version || goto erro
docker compose up -d --wait --wait-timeout 240 || goto erro
start "" http://127.0.0.1:8731/
echo Endereco para OPENWA_GATEWAY_URL no Render
docker compose logs --tail 60 tunnel | findstr /i "https://.*trycloudflare.com"
echo Se estiver vazio, aguarde alguns segundos e execute novamente.
pause
exit /b 0
:erro
echo Confira se o Docker com Compose esta instalado e iniciado. Consulte o README.
pause
exit /b 1
