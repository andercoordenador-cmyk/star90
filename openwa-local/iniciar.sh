#!/bin/sh
set -eu
cd "$(dirname "$0")"
docker compose up -d --wait --wait-timeout 240
echo 'Abra http://127.0.0.1:8731/ para vincular o aparelho.'
echo 'Endereço para OPENWA_GATEWAY_URL no Render'
docker compose logs --tail 60 tunnel | grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1
echo 'Se estiver vazio, aguarde alguns segundos e execute novamente.'
