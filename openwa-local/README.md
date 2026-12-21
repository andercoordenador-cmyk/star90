# STAR 90 • WhatsApp local da Empresa Momento

Piloto para um computador de confiança, com internet e Docker Compose v2. O GitHub distribui o código. O computador executa a integração. O projeto não cria serviços pagos, não usa GitHub Actions e não ativa IA. O OpenWA é independente da Meta e há risco de bloqueio do número. Use um número de teste sob seu controle. Mensagens recebidas passam pelo OpenWA e são encaminhadas ao CRM em grupoamconsultoria.com.br.

## Iniciar

1. Instale e inicie um ambiente Docker com Compose v2 e contêineres Linux. No Linux, Docker Engine e o plugin Compose são gratuitos. No Windows ou Mac confira se sua empresa tem direito ao uso gratuito do Docker Desktop antes de instalar. Reserve espaço para as imagens e mantenha o computador ligado.
2. Extraia o ZIP. No Windows com WinGet, abra iniciar.cmd. Ele oferece instalar o Docker Desktop se o Compose estiver ausente. Confira a licença e aprove as solicitações locais. Se precisar reiniciar, abra o mesmo arquivo novamente. No Linux ou Mac, abra o terminal nesta pasta e execute `sh iniciar.sh`. A primeira execução baixa o OpenWA do GitHub e pode demorar. Não é preciso instalar Node ou Git.
3. Abra http://127.0.0.1:8731/ no mesmo computador. No WhatsApp, use **Aparelhos conectados → Conectar aparelho** e leia o QR Code. Só faça isso se autorizar o encaminhamento das mensagens ao CRM. O painel também é acessível a outros usuários locais. Não publique imagens do painel nem envie chaves por chat.
4. No serviço **star90** do Render, em **Environment**, ajuste OPENWA_GATEWAY_URL para a URL https do trycloudflare.com exibida no terminal, sem caminhos adicionais. Preserve SDR_TOKEN_KEY ou META_TOKEN_KEY existente. Apenas se ambas estiverem ausentes, copie SDR_TOKEN_KEY do painel local. Salve e aguarde o deploy. Essas variáveis têm efeito em todo o servidor. Se já existir outro gateway em uso, pare antes de alterar a URL.
5. Em **Empresa Momento → Configuração do SDR → Conectar WhatsApp via OpenWA**, copie ID, chave de API e segredo do painel local. Salve e confira a sessão. Mantenha as respostas automáticas desligadas. Envie uma mensagem de teste de outro número e confira a caixa de entrada antes de responder manualmente.

## Limites e manutenção

O túnel rápido da Cloudflare destina-se a testes. Ele transporta as consultas do CRM e os envios de mensagens. O endereço muda quando o túnel reinicia. Rode o iniciador de novo para ver o endereço atual e atualize o Render antes de usar. Remova a URL antiga se abandonar o túnel. O plano gratuito do Render pode suspender o CRM e atrasar ou perder eventos. Não há garantia de disponibilidade contínua. Internet, energia e eventuais serviços já contratados continuam por sua conta.

Execute `docker compose stop` nesta pasta para parar. Para desvincular, encerre a sessão em Aparelhos conectados e desative o canal no CRM. Os volumes Docker guardam chaves e sessão. Não compartilhe os volumes nem os apague para atualizar. Em caso de falha use `docker compose ps` e `docker compose logs --tail 20 painel`. Nunca publique logs do gateway. A sessão é exclusiva da Momento.
