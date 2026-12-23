# Agência de Marketing IA • piloto manual

A migração aditiva 030.sql é aplicada na inicialização, mesmo com o menu oculto. Antes de homologar, faça backup e use uma base separada. Não há nova dependência. O conteúdo da biblioteca continua fixado pela revisão do catálogo local. Copy, social, design, conversão e gestão recebem referências desse catálogo.

## Acesso

Use Node 24 e npm ci. Em uma base de teste com empresa ativa, selecione o id de crm_companies e o workspace_id correspondente. O usuário precisa de associação ativa owner ou admin. Configure no ambiente do servidor o exemplo abaixo substituindo os valores pelos identificadores de homologação.

    MARKETING_ACCESS='[{"email":"gestor@example.test","workspace":"w","company":"a"}]'
    AGENCY_GROQ_API_KEY=chave_de_homologacao

A lista aceita uma entrada por combinação autorizada. Ausência ou JSON inválido fecha o acesso. Reinicie com npm start. Acesse o menu Agência de Marketing IA em /admin/agentes/marketing. CRM_ENABLED pode permanecer desligado. A chave é dispensável para editar o briefing. Remover a lista e reiniciar desativa o piloto, preservando registros.

## Validação

1. Confira a marca, revise os dados sugeridos da ficha, preencha oferta, metas e público, selecione especialistas e salve. Para a memória, registre hipótese, ação, resultado, fonte e data. A nova versão invalida aprovações pendentes.
2. Envie um objetivo sem dados pessoais. O servidor transmite à Groq o briefing, o objetivo, até cinco decisões recentes da marca e, quando aplicável, uma referência editorial. Modelo openai/gpt-oss-20b. Quatro chamadas sequenciais com limite de 20 segundos e 1.600 tokens de saída cada. Verifique tempo limite do proxy. O custo depende dos tokens e do plano Groq. A cota própria de dez tentativas por workspace em 24 horas é adicional à biblioteca. O orçamento do briefing não controla cobrança.
3. Confira orientação, jornada, AIDA e dois pareceres. Aprove ou reprove com justificativa. Peças bloqueadas exigem nova geração. A tela mostra as últimas 30 tentativas. Registros ficam no banco, com versões, atores, horários, decisões e uso reportado. A aprovação pode ser do próprio solicitante. Não existe envio público.
4. Execute npm test. Os testes de geração usam respostas controladas. Antes da produção valide Groq real, Turso, acesso de dois gestores, expiração de sessão, telas móveis, retenção e recuperação de backup. Não há agendador nesta fase. Uma interrupção pode deixar uma tentativa em produção até a próxima geração da marca após dois minutos. Não há repetição automática.
