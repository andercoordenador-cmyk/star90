# STAR 90 · Inside Sales IA

## Ativação por empresa

Em CRM → Inside Sales IA → Configuração, escolha o modelo ao instalar ou habilite a metodologia no funil SDR existente. A instalação nova oferece 12 etapas. Empresas já configuradas mantêm suas etapas. O identificador interno do funil continua sendo `moveis-planejados` por compatibilidade com os controles de acesso.

1. Ajuste nome e fuso do workspace, dias, início, fim e feriados locais. Nome e fuso afetam todo o CRM da empresa. Alterações de calendário valem para novos agendamentos. Use uma faixa diária sem cruzar a meia-noite. A IA atende 24 horas quando a metodologia e as respostas automáticas estão ativas.
2. Preencha segmento, perfil ideal, saudação e base de conhecimento. O botão Empresa Momento substitui apenas as perguntas do formulário. Antes de salvar, personalize os campos e remova dados desnecessários. Não inclua documentos pessoais sem finalidade e base legal. O histórico e as respostas são acessíveis aos usuários autorizados e podem ser processados pelo provedor de IA.
3. Marque as perguntas obrigatórias e defina respostas compatíveis separadas por vírgulas. Cada lista aceita qualquer dos seus valores. Todas as listas precisam corresponder. A comparação ignora caixa e acentos. Sem lista, uma conversa completa vai para revisão humana. O perfil ideal em texto não autoriza MQL. Use identificadores novos quando mudar o significado de um campo.
4. Escolha a etapa de qualificação após as etapas de entrada e atendimento. Configure o responsável padrão. A distribuição por carga usa vendedores ativos, desempata por e-mail e recorre ao padrão se não encontrar vendedor.
5. Defina o intervalo útil da terceira ligação. A segunda começa com 120 minutos úteis. O prazo é contado do registro de insucesso da chamada anterior. Ative as respostas após revisar o canal. Consulte o README para CRM_ENABLED, OPENAI_API_KEY, SDR_TOKEN_KEY e configuração de Meta ou OpenWA.

## Operação

Na caixa de entrada, consulte as 50 próximas tarefas e abra a ficha. Fora do expediente, a pré-qualificação cria uma revisão para a abertura. A transferência substitui essa revisão pela tarefa humana correspondente. A IA pausa na transferência. Registre o resultado de cada ligação na ficha. Na primeira e na segunda ligação sem resposta, verifique o resultado do vídeo no histórico antes de considerar uma ação manual. Ao registrar contato efetivo, a ficha recebe uma tarefa de diagnóstico, amostra e orçamento. A terceira falha encerra as ligações sem marcar perda. A recuperação de orçamentos fica fora desta entrega.

A lista de tarefas é o aviso interno ao SDR. Os indicadores consideram a data de entrada e o responsável atual. A conversão de cada etapa divide os leads que avançaram para uma etapa posterior ou venda ganha pelos que passaram pela etapa. Perdas, retornos e a etapa padrão de nutrição não contam como avanço. A ordem usada é a atual. O contato telefônico considera resultados registrados como atendidos. O prazo genérico de follow-up sem resposta fica suspenso para a metodologia.

## Implantação e reversão

Sem alteração de esquema. A configuração fica em crm_sdr_settings.data.inside e o histórico permanece nas tabelas atuais. Desative primeiro as respostas automáticas e salve para cancelar as ligações e revisões de abertura pendentes. Desabilitar apenas a metodologia com respostas ativas retoma as regras legadas, inclusive a qualificação por preenchimento. Para reverter a versão, restaure o código anterior após essa pausa. Preserve os registros comerciais.

## Agentes e transferência

Em Agentes de IA por canal, cadastre nome, especialidade e uma saudação opcional. Cada empresa pode ter um perfil geral e um para cada canal (WhatsApp Cloud, OpenWA e Instagram). O perfil específico prevalece. Os perfis usam o modelo OpenAI configurado no servidor e a base da empresa. A IA gera um resumo interno de intenção, necessidades e objeções. Confira a conversa original antes de negociar. Em caso de indisponibilidade da IA, o atendimento é encaminhado para revisão com os campos já registrados.

## Automações comerciais

Cada empresa pode criar até 20 regras. Escolha evento, canal, etapa atual, prazo e descrição. Os eventos disponíveis são entrada de lead, mensagem recebida, MQL, mudança de etapa, silêncio após resposta da IA, abertura após entrada fora do horário, tarefa vencida, proposta, ganho e perda. O editor cria tarefas e alertas internos. As transições do Kanban continuam em Movimentações autorizadas.

- Um alerta imediato fica no histórico. Um alerta com prazo ou vinculado a silêncio ou abertura aparece como tarefa. A fila mostra tarefas futuras com seu vencimento.
- A abertura usa minutos úteis. Os outros prazos usam minutos corridos. A chegada de uma resposta cancela a tarefa de silêncio pendente.
- O monitor de vencimentos verifica as tarefas operacionais a cada minuto com o worker ativo. Tarefas geradas pelas regras não disparam novas regras de vencimento.
- Exemplo para uma distribuidora. Selecione MQL, canal WhatsApp, etapa MQL, tarefa, 15 minutos e a descrição “Verificar disponibilidade de amostras”. Isso acrescenta uma tarefa à ligação inicial.

## Vídeo de acompanhamento

Cadastre o ID numérico de um vídeo já enviado para a conta WhatsApp Cloud da empresa. Deixe em branco para operação manual. Registrar Sem resposta na primeira ou segunda chamada tenta enviar o vídeo ao contato original pela API da Meta. O envio automático exige o canal WhatsApp Cloud ativo e uma mensagem do cliente nas últimas 24 horas. O recurso usa vídeo comum, sem garantia de exibição circular. OpenWA e Instagram não recebem esse envio automático.

A aceitação da API não comprova entrega ou leitura. Uma falha ou resposta incerta exige revisão no histórico. Não há repetição automática. Revise a validade do ID de mídia antes de iniciar a operação.

## Validação e limites

Use Node.js 24, npm ci e npm test. Consulte o README para configurar o servidor e os webhooks. A suíte local usa bancos isolados e respostas controladas para os serviços externos. Antes da ativação, valide com credenciais de homologação a chegada de uma mensagem, o resumo, a transferência, o recebimento do vídeo e a interrupção por pedido do cliente. Confira o acesso de vendedores com contas distintas. Não use contatos reais sem autorização.

Os avisos ficam no CRM. O modelo não envia lembretes externos ao vendedor. A qualificação compara valores exatos, sem pontuação ou faixas numéricas. A retomada automática opcional da primeira mensagem e a recuperação de orçamentos não estão ativas.

## MQL no fechamento e prazo da terceira tentativa

O modo opcional “Registrar MQL somente na venda ganha” separa a pré-qualificação do marco de MQL. A equipe recebe a cadência após os campos obrigatórios e a verificação das respostas compatíveis. Para evitar confusão no quadro, renomeie a coluna aberta de qualificação concluída para “Pré-qualificado”. Mantenha Venda Ganha como etapa final. A primeira venda ganha registrada na ficha SDR marca o MQL e encerra ligações pendentes. O histórico anterior permanece intacto.

Escolha minutos úteis ou dias corridos para o prazo da terceira ligação. Com jornada de dez horas, quatro jornadas equivalem a 2.400 minutos úteis. Quatro dias corridos equivalem a 96 horas, com ajuste para a próxima abertura quando necessário. A mudança vale para novas tentativas.

### Conexão local do WhatsApp

Um gestor pode cadastrar o canal no espaço selecionado com o pacote privado do painel local. Ele contém credenciais reais. Nunca o envie por chat, logs ou URL. O CRM exige o identificador do espaço atual, valida uma origem HTTPS de túnel rápido Cloudflare e consulta a sessão antes de salvar. Ao mudar o endereço do túnel, repita o cadastro da mesma sessão com os dados atuais. O túnel é temporário e indicado para testes.

O formato local1 protege o canal e a assinatura em separado com AES-GCM e chaves derivadas por HKDF do SESSION_SECRET estável do servidor (mínimo de 32 bytes). A mudança desse segredo exige recadastro dos canais locais. Preserve as chaves anteriores para os canais convencionais. O cadastro não habilita respostas automáticas.
