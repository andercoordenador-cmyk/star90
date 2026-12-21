@echo off
setlocal
title STAR 90 - Primeira configuracao do Render
cd /d "%SystemRoot%\System32" || exit /b 1
set "DOCKER_CONTEXT=desktop-linux"
set "PATH=%SystemRoot%\System32;%SystemRoot%\System32\WindowsPowerShell\v1.0;%ProgramFiles%\Docker\Docker\resources\bin;%LOCALAPPDATA%\Docker\Docker\resources\bin;%PATH%"
echo Abrindo o Render. Confira os NOMES das variaveis salvas em Environment.
echo Se ja houver SDR_TOKEN_KEY, META_TOKEN_KEY ou OPENWA_GATEWAY_URL, pare.
echo Nao substitua chaves ja usadas por canais do CRM.
start "" "https://dashboard.render.com/web/srv-dc1j6qe8bjmc73cldhn0/env"
choice /c SN /n /m "Nenhuma das tres foi salva e o servico e star90? [S/N] "
if errorlevel 2 exit /b 1
if not errorlevel 1 exit /b 1
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop';try { $name='star90-momento-tunnel-1'; $info=docker.exe inspect --format '{{json .State}}' $name | ConvertFrom-Json; if(!$info.Running){throw 'Docker'}; $p=docker.exe inspect --format '{{.State.Health.Status}}' star90-momento-painel-1; if($p -ne 'healthy'){throw 'Painel'}; $log=cmd.exe /d /c ('docker.exe logs --since '+$info.StartedAt+' '+$name+' 2>&1') | Out-String; $found=[regex]::Matches($log,'https://[a-z0-9-]+\.trycloudflare\.com(?=\s|$)'); if(!$found.Count){throw 'Tunel'}; $url=$found[$found.Count-1].Value; $bytes=New-Object byte[] 32; $rng=[System.Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($bytes); $rng.Dispose(); $hex=[BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant(); $data='OPENWA_GATEWAY_URL='+$url+[Environment]::NewLine+'SDR_TOKEN_KEY='+$hex; Set-Clipboard -Value $data; Write-Host 'Pronto. No Render, clique em Add from .env, cole com Ctrl+V e confirme a importacao.'; Write-Host 'Salve e aguarde Live. Nao envie capturas. Depois volte aqui.'; [void](Read-Host 'Pressione Enter para limpar a copia e sair'); if((Get-Clipboard -Raw).TrimEnd() -eq $data){Set-Clipboard -Value 'STAR 90'} }catch{Write-Host 'Nao foi possivel preparar a copia. Confira o Docker e execute iniciar.cmd.';exit 1}"
if errorlevel 1 pause
