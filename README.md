# Anderson Magalhães | Método STAR Comercial

Landing e portal do STAR 90 em português do Brasil. Projeto para desenvolvimento local. A sequência dos módulos segue a apostila STAR 90 de 2026, pp. 4–11. Os registros e checklists seguem as pp. 12–15. A assinatura visual vem da capa do PDF fornecido.

## Instalar e executar

Requisitos: Node.js 24 ou mais recente, npm e um diretório gravável para a base SQLite.

```sh
npm ci
cp .env.example .env
npm start
```

1. Preencha `ADMIN_EMAIL` e `ADMIN_PASSWORD` no arquivo `.env` antes da primeira execução. Use uma senha forte de 12 a 128 caracteres. O servidor cria a conta se esse e-mail ainda estiver disponível. Para gerar `SESSION_SECRET` localmente, use `node -p "require('node:crypto').randomBytes(32).toString('hex')"`.
2. Abra `http://localhost:3000/`. Use **Área do cliente** para entrar com o e-mail administrativo. A conta abre o painel da consultoria.
3. Cadastre uma empresa, abra seu projeto, defina a data oficial e publique o convite. A primeira versão cria um projeto STAR 90 por empresa. O preenchimento do diagnóstico e a aceitação do convite podem ocorrer antes da data oficial.
4. As migrações SQL em `migrations/` são aplicadas em transações no início da aplicação. `DATABASE_PATH` permite usar bancos separados por ambiente. Guarde a base fora de `public/` e faça cópias pelo mecanismo de backup do SQLite com a aplicação em funcionamento.

## Demonstração local

Em um banco novo de teste, configure `DEMO=1`. O servidor cria dois projetos independentes, com os logins `aurora@example.test` e `vereda@example.test`. A senha fictícia é `Estrela-demo-90!` para ambos. Cada um começa sem registros operacionais. O modo de demonstração permite que a consultoria abra o link do convite no painel quando o SMTP estiver desabilitado. A prévia da landing usa dados fictícios separados da base.

Use `npm test` para executar os testes em bancos temporários. A suíte percorre solicitação e deduplicação, cadastro, convite, redefinição de senha, versões do diagnóstico, publicação de fichas, revisões, cálculos e marcos, isolamento e download. Os testes de pagamento e IA usam respostas HTTP simuladas. O agendador é testado separadamente para deduplicação, pausa e distinção entre devolutiva e aprovação.

## Operação do portal

- **Diagnóstico**. Salve cada etapa para retomar em outra sessão. A etapa de revisão mostra todos os dados antes do envio. A consultoria pode validar ou solicitar complementos. As versões anteriores ficam no histórico. A validação gera as fichas 1 e 2. Registre a prioridade acordada para gerar a ficha 3.
- **Revisão**. Crie a ficha 4 para cada reunião. Use códigos internos da proposta e preencha ação, responsável e prazo. Marque as ações concluídas para retirá-las dos lembretes. Cada revisão comporta até seis propostas.
- **Indicadores**. A ficha 6 recebe medições manuais do Dia 1, 30, 60 e 90. Informe o período, a fonte, a população, os totais e as lacunas. Informe as datas de envio das propostas abertas para calcular a mediana sobre o conjunto disponível. A interface mostra o volume efetivamente usado. A entrada de datas é limitada a 2.000 caracteres. A comparação de taxas usa pontos percentuais.
- **Marcos e encerramento**. Registre a ficha 5 para cada marco, confira as entregas e aprove na conta da consultoria. O Dia 90 exige comparação, revisão da proposta inicial, registro da reunião conduzida pelo gestor e plano de continuidade. A aprovação guarda um retrato do comparativo. A publicação é uma ação posterior e disponibiliza o relatório em texto para consulta e download.
- **Materiais**. Libere a apostila na visão geral da empresa. O PDF fica fora do diretório público e o download exige sessão e liberação para o projeto.

## E-mail e fila

Defina uma URL absoluta em `APP_URL`, o endereço de envio em `MAIL_FROM` e a conexão SMTP em `SMTP_URL`. Use um remetente verificado. O convite expira em 72 horas e o link de recuperação em uma hora. Para validar localmente, use uma caixa SMTP de teste, cadastre um gestor com endereço fictício e abra os dois links a partir da caixa. O teste automatizado valida os tokens localmente, sem transmitir e-mails.

O processo verifica a fila na inicialização e a cada minuto. Ele prepara pautas e devolutivas, lembra pendências, registra falhas e tenta o envio até três vezes. O painel mostra itens que precisam de atenção. A pausa por empresa suspende lembretes e devolutivas. Mensagens para criação ou recuperação de acesso continuam disponíveis. As chaves de eventos deduplicam avisos e a fila verifica a pendência antes de enviar. Entregas conhecidas são anotadas por destinatário. Em caso de interrupção depois da aceitação do SMTP e antes do registro local, o transporte pode entregar uma cópia.

Os textos transacionais estão em `worker.js`. Valide os modelos com a consultoria antes de ativar o SMTP de operação. Links de acesso pendentes ficam na fila privada pelo tempo necessário ao envio. A aplicação substitui o conteúdo ao concluir ou descartar a tarefa. Restrinja permissões sobre o banco e seus backups.

## Asaas Sandbox

1. Crie um cliente fictício no Asaas Sandbox. Guarde a chave Sandbox em `ASAAS_KEY`. Na configuração do projeto, informe o identificador `cus_...` daquele cliente.
2. Cadastre a obrigação no Financeiro da consultoria, revise valor e vencimento e use **Aprovar e publicar cobrança**. Use referências distintas para obrigações e parcelas distintas. O sistema usa um identificador estável de referência externa. A tela **Pagar agora** usa a cobrança publicada.
3. Para Pix, a página privada consulta o QR Code dinâmico da mesma cobrança. Para escolha de meios, abra a fatura hospedada. Os meios oferecidos dependem da conta. Configure `APP_URL` com HTTPS em ambiente de teste acessível ao Asaas para enviar o endereço de retorno. Na página de retorno, **Consultar confirmação** consulta o provedor. O comprovante de pagamento é exibido quando fornecido.
4. Configure o webhook em `APP_URL/webhooks/asaas` com autenticação pelo cabeçalho `asaas-access-token` e o mesmo segredo em `ASAAS_WEBHOOK_TOKEN`. Selecione eventos de cobrança relevantes. A aplicação valida o token, consulta o status atualizado pelo servidor e deduplica pelo ID do evento. O status só muda após conferência da referência, do cliente e do valor. `BILL_REMINDER_DAYS` define os dias de antecedência dos lembretes.
5. Se a resposta de criação for incerta, use **Conciliar tentativa anterior**. Se a referência ainda não aparecer, confirme no próprio Asaas se a operação foi recebida. A aplicação mantém a tentativa em conciliação e evita uma segunda criação automática. Revise cobranças presas nesse estado antes de criar uma nova obrigação.
6. Para validação conectada, faça pelo menos um Pix e uma fatura hospedada com dados fictícios. Verifique retorno antes da confirmação, vencimento, pagamento, cancelamento, eventos repetidos e fora de ordem. Use o histórico administrativo e outra conta gestora para verificar a visibilidade.

O backend está fixado no Sandbox. Cobrança de produção exige configuração e autorização específicas.

- [Criar cobrança](https://docs.asaas.com/reference/criar-nova-cobranca)
- [QR Code Pix](https://docs.asaas.com/reference/obter-qr-code-para-pagamentos-via-pix)
- [Receber eventos do Asaas](https://docs.asaas.com/docs/receba-eventos-do-asaas-no-seu-endpoint-de-webhook)

## Assistente STAR 90

Configure `OPENAI_API_KEY` e `OPENAI_MODEL` com um modelo que suporte saídas estruturadas na Responses API. Essas variáveis habilitam o uso da OpenAI no assistente. As cotas padrão são em `OPENAI_PUBLIC_DAILY_LIMIT` e `OPENAI_COMPANY_DAILY_LIMIT`. A consultoria pode alterar a cota de cada empresa, inclusive para zero.

No painel do consultor, **Operacional → Agente comercial** mostra os totais das solicitações do site e gera planos para vendas, marketing e SDR. Para ativar a geração no Render, adicione `OPENAI_API_KEY` em **Environment**. O agente usa `OPENAI_MODEL` quando configurado e `gpt-4.1-mini` como padrão. São até 30 consultas por dia no painel. A API recebe os totais e o contexto digitado pelo consultor. O **Plano de hoje** mostra orientações automáticas assim que o painel é aberto. Com a chave da OpenAI, o servidor atualiza diariamente os planos de Vendas, Marketing e SDR enquanto estiver ativo. As sugestões ficam na tela para revisão manual.


Para usar o plano gratuito da Groq em `/assistente`, adicione `GROQ_PUBLIC_API_KEY` em **Environment** no Render ou em `.env` localmente. O assistente público usa `openai/gpt-oss-20b` para classificar a pergunta. Com a variável vazia, usa a configuração OpenAI existente. Se a Groq estiver configurada e atingir a cota ou falhar, a página exibe a mensagem de indisponibilidade. A página informa qual provedor processa a pergunta. Consulte os [limites da Groq](https://console.groq.com/docs/rate-limits).

Nos formulários de diagnóstico e de demonstração do CRM, a chave da Groq também habilita a triagem automática de novos contatos. Após o envio do formulário, a fila envia a descrição do desafio e o tipo de formulário à Groq. O painel **Solicitações** mostra o interesse sugerido, o resumo e um rascunho para copiar após revisão. A equipe continua responsável pelo contato. Caso a Groq esteja indisponível, a solicitação permanece disponível para atendimento manual.

O assistente público classifica a pergunta e o servidor escolhe uma resposta da base pública. O assistente privado recebe a síntese da apostila de 2026, os números calculados e a pergunta da sessão. A interface mostra a fonte por módulo e página e distingue fatos, hipóteses e dados faltantes. O modelo propõe campos para o diagnóstico. Para aplicar, o gestor confirma um conjunto de sugestões, que só preenche campos vazios de um rascunho que tenha permanecido na mesma versão. Fichas, datas, indicador, relatório e financeiro ficam sujeitos às validações e permissões do portal.

A aplicação não registra o texto integral das conversas em logs ou em uma tabela de conversas. Uma sugestão pendente fica na sessão com validade de 15 minutos para confirmação. A sessão tem prazo de oito horas. A chamada configura `store: false`. A retenção e os controles do provedor dependem da conta e da política da API. Use códigos de propostas nas mensagens e evite informações pessoais. Revise a política de tratamento antes de liberar o recurso a clientes. O uso da API tem cobrança separada da assinatura do ChatGPT.

- [Saídas estruturadas na Responses API](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses)

## Preparar uma publicação

Defina um banco persistente e um backup verificável, HTTPS, `NODE_ENV=production` e um segredo de sessão longo. Atrás de um proxy confiável com um salto, configure `TRUST_PROXY=1`. Use um único processo para a aplicação e fila nesta versão. Desabilite a demonstração, remova as variáveis de senha administrativa após o provisionamento, valide políticas de dados e teste SMTP, Asaas Sandbox e OpenAI com credenciais de teste. Confira o formulário e os dois perfis em telas estreitas e largas, incluindo navegação por teclado. A publicação depende de autorização.

### Executar em contêiner

O `Dockerfile` executa o app em Node.js 24 com um usuário sem privilégios. Monte um volume persistente em `/data` para preservar o SQLite entre implantações. Configure o proxy HTTPS com um único salto, `TRUST_PROXY=1`, `APP_URL` com a origem final e as credenciais no gerenciador de segredos da hospedagem. Use `/healthz` como verificação do processo e da conexão com o banco. Garanta que o usuário do contêiner (UID 1000) possa escrever no volume. Mantenha apenas uma instância ativa.

Exemplo de construção local: `docker build -t star90 .`. Configure o roteamento TLS e use um volume nomeado ou o disco persistente do provedor para executar a imagem.

### Hospedar sem disco pago do Render

O `render.yaml` configura um serviço Docker **Free** no Render e usa um banco remoto Turso/libSQL. O banco persiste quando o serviço for reiniciado. O portal exige essa conexão neste ambiente e interrompe a inicialização se faltar uma variável. A conta Render precisa oferecer o plano Free. O serviço pode suspender por inatividade, o primeiro acesso pode demorar e as tarefas da fila rodam enquanto o processo está ativo.

1. Crie um banco vazio `star90` no plano gratuito do Turso e gere um token de acesso com escrita exclusivo para esse banco. Guarde a URL e o token para o formulário de variáveis do Render. Para um banco já em uso, faça backup e importe os dados antes de direcionar o portal ao novo banco.
2. No Render, conecte o repositório privado e selecione **New → Blueprint**. Confira **Free** e a ausência de recursos pagos antes de confirmar.
3. Informe `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `ADMIN_EMAIL` e uma senha individual de 12 a 128 caracteres diretamente no formulário protegido do Render. O Blueprint gera `SESSION_SECRET`. A URL Turso usa `libsql://` ou `https://`.
4. Abra a URL HTTPS `onrender.com` atribuída e valide a landing, o painel e a persistência após reinicialização. A aplicação usa a origem atribuída em convites e retornos. Para um domínio próprio, ajuste `APP_URL`. Após o primeiro acesso administrativo, remova a senha de provisionamento das variáveis.
5. Para convites, recuperação e notificações por e-mail no Render Free, cadastre um remetente verificado no Brevo e configure `BREVO_API_KEY` e `MAIL_FROM`. A rota por API HTTPS funciona independentemente das portas SMTP. Asaas e OpenAI podem ser habilitados separadamente.

O teste com um servidor libSQL local descartável pode ser executado com `STAR90_TEST_REMOTE_URL=http://127.0.0.1:8080 npm test`. Use um banco novo para cada execução.

- [Limites do Render Free](https://render.com/docs/free)
- [Planos do Turso](https://turso.tech/pricing)
- [API de e-mail transacional do Brevo](https://developers.brevo.com/reference/sendtransacemail)

### Operar cobranças no Asaas Sandbox

Na cobrança em rascunho, a consultoria pode corrigir valor e vencimento. A publicação consulta a referência e verifica se o cliente vinculado tem CPF ou CNPJ antes de enviar a criação. Recusas explícitas do provedor voltam a rascunho com a mensagem disponível no painel. Se a criação não tiver resposta conclusiva, use a conciliação da cobrança existente.

Para acompanhar uma fatura já emitida, abra **Consultar cobrança existente**. Use a referência do registro ou o ID `pay_...`. O portal protege o vínculo conferindo o cliente e o valor. Para fatura externa sem referência, também confere o vencimento. Depois de vincular, **Consultar Asaas** atualiza o status. Para automatizar as confirmações, mantenha o webhook configurado e selecione pelo menos `PAYMENT_CONFIRMED` e `PAYMENT_RECEIVED`. Valide com uma cobrança em aberto no Sandbox antes de usar o fluxo operacional.

Por padrão, a fatura hospedada não solicita redirecionamento ao final. Se a conta Asaas aceitar a URL de retorno, configure `ASAAS_CHECKOUT_RETURN=1` e `APP_URL` com a origem HTTPS do portal. O status é confirmado pelo Asaas, independentemente do redirecionamento.

### Google Agenda e Google Meet

1. No projeto do Google Cloud da conta da agenda, habilite **Google Calendar API**, configure a tela de consentimento e crie um cliente OAuth do tipo **Aplicativo da Web**.
2. Adicione `https://star90.onrender.com/admin/google-agenda/retorno` como URI de redirecionamento autorizada para o endereço atual. Em outro domínio, use o mesmo caminho na origem definida por `APP_URL`.
3. No Render, adicione `GOOGLE_CALENDAR_CLIENT_ID` e `GOOGLE_CALENDAR_CLIENT_SECRET` e implante. Mantenha `SESSION_SECRET` estável. O portal usa esse segredo para proteger a autorização armazenada no banco. Se o aplicativo OAuth estiver em teste, inclua a conta da agenda em **Test users** e considere a validade limitada das autorizações do Google.
4. Como administrador, abra **Empresas → empresa → Videochamada → Conectar Google Agenda** e selecione a conta Google reservada para a agenda. O portal pede acesso aos eventos dos calendários próprios e agenda no calendário principal dessa conta.
5. Escolha data, horário de Brasília e duração em **Agendar e gerar link do Meet**. Se o Google estiver preparando a conferência, use **Concluir geração do link**. Assim que o link estiver pronto, o cliente vê a data e o botão **Entrar no Google Meet** na área dele. O evento fica privado na agenda, o portal não envia convites por e-mail e o anfitrião usa os controles de entrada do Google Meet.

- [Configurar OAuth no Google Cloud](https://developers.google.com/identity/protocols/oauth2/web-server)

### Videochamada incorporada

O STAR 90 usa o Jitsi as a Service (JaaS da 8x8) para abrir câmera e áudio na área da empresa. No Render, configure `JAAS_APP_ID`, `JAAS_KEY_ID` e `JAAS_PRIVATE_KEY` com as credenciais da conta JaaS. Cole a chave privada RSA em PEM, incluindo a primeira e a última linha. Mantenha a chave apenas nas variáveis do servidor.

Com a integração ativa, o administrador pode abrir uma sala imediata ou agendar a sala pelo Google Agenda. O evento aponta para o portal STAR 90. O cliente entra pela página protegida `/cliente/videochamada` e recebe autorização temporária para a sala da empresa. O Google Agenda e o serviço de vídeo têm credenciais independentes. Os links de Meet salvos anteriormente continuam disponíveis no portal.

- [Criar e gerenciar chaves JaaS](https://developer.8x8.com/jaas/docs/api-keys-overview/)

Para convidar alguém sem cadastro, abra a sala da empresa como administrador, clique em **Gerar link de convidado** e compartilhe o endereço exibido. Cada empresa tem um convite independente, válido por 24 horas para a sala correspondente. Use **Revogar link** para bloquear novas entradas. Participantes já conectados permanecem sob os controles de moderação da chamada, e a autorização JaaS já emitida vence em até 15 minutos.

### Recuperar administrador sem e-mail

Use a opção de recuperação do Render se o envio de e-mail estiver indisponível. Configure `ADMIN_EMAIL` com o endereço administrativo existente e adicione temporariamente `ADMIN_RECOVERY_PASSWORD` com uma senha inédita de 12 a 128 caracteres. Após implantar, aguarde no log **Recuperação administrativa concluída**, entre com a nova senha e remova a variável temporária. O processo altera apenas contas administrativas existentes e invalida as sessões e os links de recuperação anteriores. A mesma solicitação é aplicada uma vez. Mantenha `SESSION_SECRET` estável.

### Chat comercial público da AM Consultoria

O widget está em `/` e `/metodo`. Edite `knowledge/comercial.md` com informações comerciais aprovadas. O atendimento geral usa a API Responses da OpenAI em streaming. A coleta conversacional ocorre separadamente, após o visitante autorizar contato, e entra em **Operacional → Solicitações**. A API do modelo recebe a pergunta geral, sem receber os campos do cadastro. Oriente os visitantes a deixar dados pessoais apenas nas etapas de contato. O chat não grava a conversa. As métricas agregadas diárias ficam em `sales_chat_events` com os eventos `chat_aberto`, `lead_qualificado` e `handoff_humano`.

1. Com Node.js 24, use `npm ci`, copie `.env.example` para `.env` e configure `OPENAI_API_KEY`. Rode `npm run dev` e abra `http://localhost:3000/`. Use `npm test` para validar o fluxo com API simulada.
2. Opcionalmente escolha `SALES_CHAT_MODEL` (ou use o modelo compartilhado / `gpt-4.1-mini`), `SALES_CHAT_DAILY_LIMIT` (100 por padrão), `SALES_CHAT_BOOKING_URL` (HTTPS) e `SALES_CHAT_WHATSAPP` (DDI + DDD + telefone, só dígitos).
3. No Render, adicione as variáveis em **star90 → Environment**. O Docker inclui a base e aplica a migração ao iniciar. O widget usa o mesmo domínio do site. A fila interna dispensa webhook. Se a chave estiver ausente ou o provedor falhar, o chat orienta a solicitar um retorno humano, e a captura de contato continua disponível.

### Prospecção ativa

Em **Operacional → Prospecção**, informe segmento e cidade/UF e clique em **Buscar e qualificar com IA**. A busca usa primeiro o recorte local de CNPJs. Fora da cobertura, consulta o Brave Search quando `BRAVE_SEARCH_API_KEY` está configurada. A qualificação usa `OPENAI_API_KEY`, com `gpt-4.1-mini` como padrão em `OPENAI_MODEL`. `HUNTER_API_KEY` é opcional e complementa as buscas que usam o Brave com e-mails comerciais publicados. As chaves ficam em **Environment** no Render ou no `.env` local.

O recorte padrão em `materials/cnpj-catalog.json` cobre **Distribuidoras técnicas · Curitiba/PR**. Quando esse é o único recorte disponível e o Brave não está configurado, clique em **Buscar empresas na base** e selecione uma empresa na lista de resultados. O recorte é uma seleção parcial de estabelecimentos ativos do CNAE 4669-9/99. A origem é a base aberta de CNPJs da Receita Federal, competência 2026-11, disponibilizada no [espelho Parquet](https://huggingface.co/datasets/andrelacerda23/cnpj-dados-receita-brasil-2026-11/tree/801d9b0f0a497cd0a18fd23bcebbe18385df4663). O arquivo contém CNPJ, nome fantasia e atividade. O canal comercial, o site e sinais específicos ficam para conferência. A busca cadastral funciona sem IA. As sugestões para um registro do recorte são geradas sob demanda, pelo botão **Gerar sugestões com OpenAI** na ficha, quando a chave está configurada.

Para atualizar o recorte, gere o SQLite com [cnpj-sqlite](https://github.com/rictom/cnpj-sqlite) fora do Render e exporte apenas os registros pertinentes. Por exemplo, rode `python3 scripts/export-cnpj-catalog.py cnpj.db recorte.json --mes 2026-11 --uf PR --municipio 7535 --segmento "Distribuidoras técnicas" --cnae 4669999`. Revise o recorte e substitua o arquivo em `materials/` em um deploy ou aponte `CNPJ_CATALOG_PATH` para um JSON acessível ao servidor. O portal exibe a competência e a cobertura do arquivo carregado. A mesma raiz de CNPJ só entra uma vez na fila.

A consulta por CNPJ e o cadastro manual funcionam sem chaves. Para qualificar com uma fonte manual, informe o endereço e, quando possível, o trecho que sustenta o sinal comercial. A ficha conserva a fonte, e a abertura do rascunho só cita o sinal após a conferência da equipe. O descadastro retira o canal da fila e conserva o bloqueio de duplicatas. Configure `APP_URL` se o site usar um domínio público diferente do Render para gerar os links de descadastro.

As páginas oficiais de contato conferidas para o piloto ficam em `materials/prospeccao-canais.json`, vinculadas ao CNPJ completo. A ficha mostra a fonte e permite adotar o canal com **Usar este canal**. Para os demais registros há uma busca direcionada e um atalho para a edição do canal.

Os limites diários são 15 empresas e 5 aprovações, com possibilidade de redução em `OUTBOUND_DAILY_LEADS` e `OUTBOUND_DAILY_SENDS`. Em **Ver rascunho**, revise o texto e confirme o destinatário. **Abrir para envio manual** abre o aplicativo externo. Depois de enviar, **Registrar envio manual** inicia lembretes para a equipe. A abertura do aplicativo e a cópia do rascunho não contam como envio. Os indicadores do dia usam o fuso de São Paulo.

#### Cadência automática por e-mail

- A conexão comercial usa o [Resend](https://resend.com/docs/api-reference/emails/send-email), separada das credenciais transacionais do portal. Configure `OUTBOUND_RESEND_API_KEY` com uma chave autorizada a enviar e consultar e-mails enviados e recebidos, `OUTBOUND_RESEND_FROM` com um remetente verificado e `OUTBOUND_REPLY_DOMAIN` com o domínio de recebimento configurado no Resend. O domínio deve aceitar os aliases de resposta gerados pelo STAR 90. Use uma conta dedicada quando possível. O link de descadastro usa o endereço público de `APP_URL`.
- O [Resend exige destinatários autorizados](https://resend.com/legal/acceptable-use). Registre na ficha a autorização da empresa antes do primeiro envio. Um contato público na base cadastral não é evidência de consentimento. Os demais canais seguem pelo fluxo manual.
- O worker confirma o envio no Resend, monitora a caixa de respostas e envia uma mensagem interna periódica de verificação quando há envios pendentes. Os retornos aguardam uma verificação recente e uma consulta bem-sucedida da caixa. A automação requer um processo sempre ligado. O plano gratuito do Render suspende o processo após inatividade, o que pode atrasar a cadência.
- Revise os prazos antes de iniciar. Os padrões são o 2º e o 5º dia útil após o primeiro envio, às 10h no fuso de Brasília. Dias úteis consideram segunda a sexta. Uma resposta ou um descadastro interrompe a cadência. Em caso de resultado incerto, o worker procura o envio no Resend pelo endereço de resposta exclusivo. Uma tentativa incerta não é reenviada automaticamente. `OPENAI_API_KEY`, já usada no projeto, pode gerar os retornos do histórico confirmado. O sistema usa textos padrão quando a IA está indisponível.
- Use `npm test` para validar o fluxo com o Resend simulado. Para operar com mensagens reais, confirme a configuração de recebimento e teste primeiro com uma caixa autorizada que você controla.

### Backup e recuperação do banco de produção

A STAR 90 usa Turso/libSQL como banco persistente no Render. Verifique a janela de recuperação do plano no painel Turso. Para validar um backup, restaure o ponto desejado em **um banco separado**, gere um token exclusivo e aponte uma instância de teste para a cópia. Confira integridade, login, cadastros, documentos e cobranças antes de considerar o backup recuperável. Mantenha as cópias com acesso restrito. O banco de produção continua sendo a fonte de dados durante esse teste.

Referência do provedor: [restauração no Turso](https://turso.tech/blog/turso-now-supports-database-branching-and-point-in-time-restore-eaadb8c4dce5).

## CRM comercial e SDR

O CRM e o SDR ficam desativados por padrão. Os registros permanecem no banco. Para usar o módulo em um ambiente separado ou restaurá-lo, configure `CRM_ENABLED=1` e reinicie o serviço. A Biblioteca de Agentes IA tem acesso independente em `/admin/agentes`.

Abra **CRM → Caixa de entrada SDR → Configuração** e instale **Móveis planejados**. O modelo entra como um funil adicional. As etapas, as perguntas, a etapa de entrada e as regras de transição podem ser ajustadas por workspace. Configure os horários, a base de conhecimento e o responsável padrão antes de ativar as respostas automáticas. O prazo de follow-up sem resposta fica na configuração do SDR. Os SLAs de alertas do funil ficam em **Kanban → Liderança**.

### Demonstração

1. Use um banco separado e inicialize a aplicação com `CRM_ENABLED=1 SDR_DEMO=1 npm start`. A demonstração funciona sem credenciais externas.
2. Em **Configuração**, instale o modelo e habilite o SDR em um horário de atendimento que inclua o momento do teste.
3. Em **Caixa de entrada → Simular mensagem recebida**, escolha WhatsApp via OpenWA e envie `Olá` com um identificador fictício.
4. Simule `ambiente: cozinha; cidade: São Paulo; fase: obra; prazo: dezembro` para o mesmo identificador. Abra a ficha e confira **Qualificado**, as mensagens de evidência e a tarefa de revisão.
5. Para testar atendimento humano, crie outra conversa e selecione **Assumir atendimento**. Envie uma mensagem simulada. A ficha registra a mensagem e o SDR fica pausado até a reativação explícita.

### Configuração do WhatsApp via OpenWA

Esta implementação usa o gateway `ridbay/openwa`, que conecta pelo WhatsApp Web. Use a integração Cloud abaixo para conectar um número pela API oficial da Meta.

1. Hospede um gateway OpenWA com HTTPS e armazenamento persistente para as sessões. Crie uma sessão para o workspace e vincule o WhatsApp pelo fluxo do próprio gateway.
2. No Render, preencha `OPENWA_GATEWAY_URL` com a origem HTTPS do gateway e `SDR_TOKEN_KEY` com 32 bytes em hexadecimal. Gere a chave com `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. Preserve a mesma chave entre deploys para manter os canais conectados.
3. Crie uma API key limitada à sessão, com permissão de consultar a sessão e enviar mensagens. Cadastre o webhook `https://SEU-DOMINIO/webhooks/sdr/openwa` para `message.received`, com um segredo exclusivo e pelo menos 32 caracteres.
4. Em **CRM → Caixa de entrada SDR → Configuração**, salve o ID da sessão, a API key e o mesmo segredo definido no webhook. Confirme a recepção com um segundo número de teste e envie uma resposta manual pela ficha antes de ativar a automação.
5. Para análise automática de conversas reais, configure `OPENAI_API_KEY` e, opcionalmente, `OPENAI_MODEL`. Se a IA estiver indisponível, a conversa é encaminhada à equipe e a caixa de entrada continua disponível.

A STAR 90 verifica o HMAC SHA-256 do corpo recebido com o segredo da sessão. Cada sessão só pode pertencer a um workspace. O CRM registra aceitação do envio pelo gateway, e envios sem resposta voltam para revisão. Mensagens de texto, histórico e qualificação estão disponíveis. No recebimento de mídia, a ficha registra que chegou uma mensagem sem texto.

- [Autenticação do OpenWA](https://docs.open-wa.org/guides/authentication)
- [Webhooks do OpenWA](https://docs.open-wa.org/guides/webhooks)
- [API de mensagens do OpenWA](https://docs.open-wa.org/guides/sending-messages)

### Canais oficiais opcionais

| Canal | Variáveis no servidor | Configuração do aplicativo |
| --- | --- | --- |
| WhatsApp Business Cloud API | `META_APP_ID`, `META_APP_SECRET`, `META_WHATSAPP_CONFIG_ID`, `META_WHATSAPP_VERIFY_TOKEN`, `SDR_TOKEN_KEY` | Embedded Signup com Facebook Login for Business, domínio autorizado, webhook `/webhooks/sdr/whatsapp` com campo `messages` e acesso a `business_management`, `whatsapp_business_management` e `whatsapp_business_messaging`. |
| Instagram Login | `META_INSTAGRAM_APP_ID`, `META_INSTAGRAM_APP_SECRET`, `META_INSTAGRAM_VERIFY_TOKEN`, `SDR_TOKEN_KEY` | Conta profissional, URI HTTPS `/admin/crm/sdr/instagram/callback` na origem `APP_URL` e webhook `/webhooks/sdr/instagram` com campo `messages`. Permissões `instagram_business_basic` e `instagram_business_manage_messages`. |

Revise o acesso avançado, App Review, a verificação da empresa e os requisitos de provedor de tecnologia aplicáveis antes de conectar empresas externas. Defina `META_GRAPH_VERSION` quando precisar usar a versão aprovada no aplicativo. Os webhooks usam `X-Hub-Signature-256` e os tokens de acesso são cifrados e vinculados a workspace e canal. Canais Cloud que exigirem renovação podem ser reconectados na configuração.

O texto livre exige uma mensagem recebida nas últimas 24 horas. Fora da janela, o envio pelo WhatsApp Cloud exige autorização registrada e um modelo de texto aprovado sem variáveis. Pedidos de interrupção bloqueiam novos envios e propagam para identidades vinculadas e verificadas pela equipe.

- [WhatsApp Embedded Signup](https://developers.facebook.com/docs/whatsapp/embedded-signup/)
- [WhatsApp Cloud API](https://developers.facebook.com/docs/whatsapp/cloud-api/)
- [Instagram API com Instagram Login](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/)

Para validar o Instagram da empresa, use uma conta profissional. No app Meta, informe a URL de retorno do Instagram Login e cadastre a URL do webhook com o mesmo token de verificação que o servidor usa. Inscreva o campo **messages**. No CRM, abra **Caixa de entrada SDR → Configuração → Conectar Instagram profissional** e confirme o perfil exibido pela Meta. Envie uma mensagem a partir de uma segunda conta de teste e responda pelo CRM. Confira os horários de recebimento e envio na configuração do canal. A autorização e os testes de entrega aparecem como estados distintos.


### Piloto e verificações

O administrador da plataforma cria o workspace e copia o link de senha do proprietário. Os gestores podem criar acessos de equipe de um único workspace. A função de vendedor limita o acesso a conversas atribuídas. A função de leitura permite consultar os registros da empresa. A atribuição de responsável aparece no Kanban e as ações registram o usuário e a evidência correspondente.

Em **Indicadores do SDR**, o período usa a data de entrada do lead. O tempo de primeira resposta considera os leads com envio aceito, a taxa de qualificação acompanha o evento registrado pelo SDR e a taxa de agendamento considera reuniões confirmadas entre os qualificados. O consumo é registrado em UTC por workspace, com contagem de mensagens e uso de IA. Essa medição serve ao piloto e à futura definição de franquias.

`npm test` valida o processamento de webhook assinado do OpenWA, deduplicação, envio confirmado a um gateway simulado, opt-out, mudança de etapa com evidência, persistência, pausa, métricas e isolamento. A conexão por QR, as chamadas aos provedores com credenciais reais e a revisão OAuth da Meta devem ser validadas no ambiente de homologação. Em um host que suspende o serviço, o processamento da fila só ocorre enquanto a aplicação está ativa. Para atendimento contínuo, use uma instância sempre ativa.

## Biblioteca de Agentes IA

Proprietários e administradores de workspace acessam **Biblioteca de Agentes IA**. O catálogo foi importado de [Agency Agents](https://github.com/msitarzewski/agency-agents), sob licença MIT. O snapshot contém o commit completo, caminhos e Markdown original. A licença acompanha o catálogo em `knowledge/agency-agents/`.

A importação é local e revisada. Para preparar uma atualização, clone o repositório oficial separadamente, escolha o commit e execute `node scripts/import-agency-agents.mjs /caminho/agency-agents <sha-completo>`. Revise o diff do catálogo e da licença antes de publicar. Versões já registradas no banco ficam disponíveis a perfis e tarefas vinculados àquele commit. Personalizações são armazenadas no perfil do workspace.

Para habilitar a execução de tarefas internas, configure `AGENCY_GROQ_API_KEY` no servidor. Habilite um agente na biblioteca e delegue uma tarefa manualmente. Envie somente dados autorizados para processamento pelo provedor. A fila registra o resultado e o consumo de tokens informado pela Groq. Tarefas internas de texto ficam concluídas assim que o resultado é salvo. A tela atualiza o status automaticamente. O motor processa uma tarefa por vez, aceita até 10 delegações por workspace a cada 24 horas e limita a duração de cada chamada a 25 segundos. Pausar um agente cancela as tarefas pendentes e descarta resultados de chamadas que já tenham começado. Uma chamada em trânsito ainda pode consumir tokens.

O piloto cobre entregas internas de texto que a equipe pode revisar quando precisar. Ferramentas de CRM, delegação entre agentes, conciliação monetária de consumo, publicação e envio de mensagens dependem das etapas seguintes.

## Chamados de suporte no ITFlow

A integração é opcional. Instale o ITFlow separadamente e configure `ITFLOW_BASE_URL` com a URL HTTPS da sua instalação, sem `/api/v1` no final. Cadastre `ITFLOW_API_KEY` como segredo do servidor. A chave deve aceitar autenticação pelo cabeçalho `X-API-Key`, ler e criar chamados e estar autorizada para as empresas vinculadas. Use uma chave de serviço dedicada. Não inclua a chave em uma URL.

Configure `ITFLOW_CLIENT_MAP` com um objeto JSON que liga cada ID de projeto STAR 90 ao ID numérico do cliente correspondente no ITFlow. O ID do projeto aparece em `/admin/projetos/<id>`. Por exemplo, `{"projeto-exemplo":123}`. Cada cliente ITFlow pode ser vinculado a um único projeto.

Novas solicitações dos projetos vinculados são gravadas no STAR 90 antes de entrar na fila de envio. O ITFlow recebe o assunto, a descrição e a referência do pedido, sem disparar notificações de abertura. O agendador consulta a situação dos chamados ativos a cada poucos minutos enquanto o serviço está em execução. Chamados resolvidos ou fechados aparecem como concluídos. Empresas sem vínculo e solicitações anteriores seguem o fluxo local.

Se o envio ficar sem confirmação, o STAR 90 preserva o pedido e o encaminha para revisão em **Solicitações**. Procure no ITFlow a referência `STAR90-<id>`, gravada no campo de referência externa do chamado, antes de criar outro. Use **Vincular chamado existente** com o ID numérico do chamado encontrado. O servidor confirma a empresa e a referência antes de gravar o vínculo. Se não houver chamado no ITFlow, a equipe pode tratar a solicitação localmente.

## Proteção temporária do site

Defina `SITE_ACCESS_ENABLED=1` e `SITE_ACCESS_PASSWORD` como variável secreta no ambiente,
usando HTTPS. No diálogo do navegador, entre com o usuário `am` e a senha configurada.
Sem uma senha configurada, o modo protegido bloqueia o conteúdo. Desative com
`SITE_ACCESS_ENABLED=0` e reinicie o serviço. A proteção vale antes dos arquivos,
do formulário, do chat e do portal. Durante esse modo, webhooks de terceiros sem
as credenciais da proteção não são aceitos. A verificação técnica `/healthz`
continua disponível, exibindo apenas “Site em construção” sem credenciais.
