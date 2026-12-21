@echo off
setlocal
cd /d "%~dp0" || goto erro
set "DOCKER_CONTEXT=desktop-linux"
if not exist renovar.mjs goto erro
docker compose -f compose.yaml stop tunnel painel || goto erro
docker compose -f compose.yaml up -d --wait gateway || goto erro
docker compose -f compose.yaml run --rm -T --no-deps painel node --input-type=module - < renovar.mjs || goto erro
docker compose -f compose.yaml up -d --wait painel || goto erro
start "" http://127.0.0.1:8731/
echo Tunel pausado. Para voltar a conectar, use iniciar.cmd e confira o novo endereco.
pause
exit /b 0
:erro
echo Verifique se o Docker esta aberto. Mantenha o tunel parado ate concluir a renovacao.
pause
exit /b 1
