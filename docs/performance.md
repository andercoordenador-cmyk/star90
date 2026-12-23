# STAR 90 Performance Intelligence • Fase 7

## Homologação

Acesse Agência de Marketing IA → Performance e PDCA. O escopo é a empresa selecionada em MARKETING_ACCESS. O piloto herda as permissões de gestor, sessão, proteção CSRF e isolamento por workspace e marca. A migração aditiva 035.sql cria as configurações, janelas, leituras e registros de análise. Não acrescenta pacotes npm. Antes de iniciar, faça backup e use homologação isolada.

1. Para medir, vincule uma conta de teste com instagram_business_manage_insights conforme o [guia de Instagram](instagram-marketing.md). O painel inclui publicações do STAR 90 confirmadas com ID da mídia e horário. Confirmação sem ID não é suficiente. Não importa o histórico externo da conta.
2. Para consulta manual, use Atualizar métricas no histórico do Instagram. Para acompanhamento periódico, defina MARKETING_INSIGHTS=1, reinicie o processo e autorize a coleta para a conta no painel. O padrão é desligado. Não é necessário liberar envios nem agendamentos. A desconexão desativa o acompanhamento da marca.
3. Para interromper a rotina, desative a autorização da marca ou use a pausa do calendário. A pausa geral ou local impede novas etapas da coleta automática. Para desligar todo o monitoramento automático no servidor, use MARKETING_INSIGHTS=0 e reinicie. As leituras anteriores continuam disponíveis. Para reverter o código, preserve as tabelas e desligue a rotina antes de retornar à versão anterior.
4. Valide npm test e node --test test/performance.test.js. Os testes locais usam SQLite e respostas controladas. Confirme no Turso de homologação a aplicação da migração, concorrência, rede, custos de leitura e gravação, carga e restauração. Compare cada indicador com a mesma conta, mídia e período na Meta antes de usar em produção.

## Como ler o painel

A API fornece métricas acumuladas da mídia. O programa reserva leituras em 24 h, 72 h, 7 dias e 30 dias desde a confirmação da postagem. Uma medição feita em 24 h e 20 minutos é identificada pelo horário real. A tolerância escolhida é de duas horas após cada marco. As janelas não são somadas. Dados anteriores à implantação só entram se o marco ainda estiver aberto ou no futuro. Um total atual não recupera o passado.

O processo web ativo tenta até cinco janelas por ciclo, aguarda cinco minutos entre ciclos e reserva cada janela por cinco minutos. Falha total admite até três tentativas, com intervalo de 15 minutos. Uma leitura parcial válida é preservada como parcial. Consultas manuais têm registros próprios e não reescrevem os marcos. Suspensão prolongada da hospedagem pode produzir janelas perdidas.

Cada tentativa usa de cinco a nove requisições conforme o formato. São consultadas visualizações, alcance estimado, interações e compartilhamentos. Para Feed e Reels também há curtidas, comentários e salvamentos. Seguidores atribuídos à mídia são consultados para Feed e Stories. Reels têm tempo médio de reprodução e taxa de pulos nos três segundos iniciais. Esses indicadores não substituem a curva completa de retenção nem o crescimento líquido da conta. O painel usa reach. A [referência oficial de Insights da mídia](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights) informa que viewers não está disponível pelo Instagram Login. Métricas podem faltar por versão, formato, privacidade ou validade da mídia, especialmente Stories.

O painel recorta as últimas 100 publicações da empresa, separa as contas e compara uma janela por vez. A taxa de interação por alcance é o total de interações dividido pelo alcance estimado da peça. Pode superar 100% se uma pessoa interagir várias vezes. Cada grupo mostra a mediana das taxas disponíveis. O horário é do workspace. O grupo de campanha é o tipo declarado no estúdio, não uma campanha de anúncios. Atingir três peças por grupo só permite sugerir hipóteses. Não implica significância nem causalidade.

## Indicadores comerciais

A equipe pode registrar números reais de um relatório identificável para uma publicação, com data de corte, origem e método de atribuição. Use totais acumulados da mesma coorte e valores em reais. Campos vazios ficam indisponíveis. Zero informado é preservado. Divisão por zero não produz taxa. A maior data de corte aparece no painel e, em empate, vale o registro mais recente. O histórico permanece no banco. Não atribua a mesma venda integralmente a várias peças. Não inclua dados pessoais em textos livres.

| Indicador | Cálculo |
|---|---|
| CTR | Cliques ÷ impressões |
| CPC e CPL | Gasto em mídia ÷ cliques ou leads únicos |
| CAC | Custo total de aquisição ÷ novos clientes |
| Conversão | Novos clientes ÷ leads únicos |
| ROAS | Receita atribuída ÷ gasto em mídia |
| ROI | (Margem antes do marketing − custo total de aquisição) ÷ custo total de aquisição |

MQL e SQL devem seguir definições comerciais consistentes. Os avisos de gargalo são hipóteses para verificar. Os valores são declarados pelo gestor e não conciliados automaticamente com o CRM, o financeiro ou o gerenciador de anúncios. A Fase 8 apresenta a coorte captada por links de campanha em um bloco separado. Consulte campanhas-crm.md.

## Testes A/B

Cadastre a hipótese, uma única dimensão, versões A e B, audiência comparável, orçamento, conversão binária, taxa inicial, diferença mínima em pontos percentuais e prazo. O sistema calcula uma meta de pessoas por grupo pela aproximação normal de duas proporções com distribuição 1:1, poder de 80% e nível bilateral de 5%. Aplica piso de 100 participantes e critério conservador de pelo menos dez eventos e dez não eventos esperados por grupo.

A distribuição é externa. Não há compra de mídia, divisão automática de público ou validação independente das informações inseridas. Após o prazo, registre uma única vez os totais e a origem. Sem confirmação de randomização, o resultado é observacional. Mesmo com confirmação, o sistema sinaliza volume insuficiente ou desequilíbrio relevante entre os grupos. O intervalo de 95% para B menos A usa o método de Newcombe com intervalos de Wilson. Uma indicação favorável exige intervalo sem zero e diferença observada de pelo menos o efeito mínimo planejado. Isso não demonstra que o efeito verdadeiro excede o mínimo. Não há correção por múltiplos testes. Evite reaproveitar o mesmo público em vários experimentos para selecionar apenas resultados favoráveis.

## PDCA e IA

Planejar registra hipótese, meta e prazo por publicação. Executar registra a alteração feita. Verificar exige o resultado e uma evidência. Agir registra o aprendizado e a correção. Cada etapa mantém autor, horário e vínculo à anterior. Não há aplicação automática de mudanças em orçamento, calendário ou publicações.

Apenas conclusões autorizadas no passo Agir entram na memória enviada aos agentes. São usadas as cinco últimas compartilhadas daquela marca. Se AGENCY_GROQ_API_KEY estiver configurada, o painel permite solicitar uma hipótese após consentimento explícito. A Groq recebe a dimensão, a janela e os dois grupos extremos elegíveis com rótulo, tamanho e mediana. Um rótulo de CTA contém o texto da chamada. Há até três tentativas por workspace em 24 horas, separadas da cota de criação, com até 1.200 tokens de saída por chamada. O operador deve revisar a hipótese, o teste sugerido e as limitações. Custos dependem do provedor e do volume. Defina retenção, acesso, tratamento de exclusão e revisão de conteúdo antes da operação real.
