# OpenWA no Windows sem mensalidade de hospedagem

Use um computador Windows que possa ficar ligado durante o atendimento. A sessão e a configuração do OpenWA ficam em um volume local do Docker. A STAR 90 continua no Render. O túnel HTTPS temporário serve para validar a integração com um número de teste.

## Iniciar no Windows

1. Instale o [Docker Desktop para Windows](https://docs.docker.com/desktop/setup/install/windows-install/) se a sua empresa se enquadrar na licença gratuita. Confira os [termos e alternativas](https://docs.docker.com/subscription-billing/desktop-license/).
2. Abra o Docker Desktop e espere o motor iniciar. Abra o PowerShell na pasta que contém este arquivo e execute:

   ~~~powershell
   docker compose up -d
   Invoke-RestMethod http://127.0.0.1:2785/api/health
   ~~~

3. Após o teste retornar o status `ok`, abra [o painel local do OpenWA](http://127.0.0.1:2785). Para consultar a chave administrativa gerada no primeiro início, use o PowerShell:

   ~~~powershell
   docker compose exec -T openwa cat /app/data/.api-key
   ~~~

4. Crie a sessão **star90**, inicie-a e escaneie o QR Code pelo menu **Aparelhos conectados** do WhatsApp. Em **API Keys**, crie uma chave com papel **Operator** e escopo limitado à sessão **star90**. Guarde o ID da sessão e essa chave para preencher a STAR 90. A chave administrativa fica no computador.

## Conectar à STAR 90

1. Inicie o túnel temporário e localize a URL HTTPS de **trycloudflare.com** exibida nos logs.

   ~~~powershell
   docker compose --profile piloto up -d
   docker compose logs --tail 50 tunnel
   ~~~

2. No Render, abra **star90 → Environment** e salve a URL do túnel em **OPENWA_GATEWAY_URL**, sem caminho após o domínio. Se **SDR_TOKEN_KEY** estiver ausente, gere uma chave de 64 caracteres hexadecimais e salve no Render. Preserve o valor entre deploys.
3. No OpenWA, adicione à sessão um webhook para **https://grupoamconsultoria.com.br/webhooks/sdr/openwa**, selecione **message.received** e preencha um segredo de assinatura próprio com pelo menos 32 caracteres.
4. Após o Render publicar as variáveis, abra **CRM → Caixa de entrada SDR → Configuração** na STAR 90. Instale o modelo de móveis planejados, se necessário. Em **Conectar WhatsApp via OpenWA**, informe o ID da sessão, a chave Operator e o mesmo segredo de assinatura usado no webhook.
5. Envie uma mensagem de um segundo número para o WhatsApp vinculado. Abra a conversa na caixa de entrada e teste uma resposta manual. A configuração inicial deixa as respostas automáticas pausadas.

No PowerShell, execute o bloco uma vez para cada segredo. Use valores diferentes para o Render e o webhook. Mantenha as chaves e o QR Code fora do chat.

~~~powershell
$bytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
[BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
~~~

## Disponibilidade

O Quick Tunnel da Cloudflare serve para testes e pode gerar outro endereço a cada reinício. Se o endereço mudar, atualize **OPENWA_GATEWAY_URL** no Render. Para um endereço fixo, use um túnel nomeado com um domínio ou subdomínio gerenciado pela Cloudflare. O computador e o Docker precisam estar ligados durante o atendimento. O serviço Free da STAR 90 também pode dormir quando fica inativo.

Para pausar o piloto, rode **docker compose --profile piloto stop**. Para retomar, rode **docker compose --profile piloto up -d**. Mantenha o volume **openwa-data** para preservar a sessão.

- [Instalação local do OpenWA](https://docs.open-wa.org/getting-started/quick-start)
- [Chaves e papéis do OpenWA](https://docs.open-wa.org/guides/authentication)
- [Túneis temporários da Cloudflare](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)
