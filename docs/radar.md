# STAR 90 Trend Intelligence · piloto

## Ativação em homologação

1. Sobre a Fase 2, instale com npm ci e inicie o servidor Node 24. A migração aditiva 031.sql cria radar_settings e radar_runs. Antes da migração faça backup. A coleta começa desativada. O leitor XML usa sax 1.4.4, licença [Blue Oak 1.0.0](https://blueoakcouncil.org/license/1.0.0). Preserve o aviso de licença ao distribuir.
2. Siga [o guia do piloto](marketing-piloto.md). Com permissão explícita em MARKETING_ACCESS e perfil de gestor ativo, salve o briefing, abra Agência de Marketing IA → Radar de Tendências e marque apenas fontes autorizadas para sua operação. Termos públicos podem incluir segmento, concorrente e hashtags. Evite dados pessoais. Um gestor ativa a coleta para a marca. Revogar seu acesso interrompe novas coletas até outro gestor autorizado salvar a configuração.
3. A primeira consulta ocorre no próximo ciclo do servidor, normalmente em até cinco minutos. Reabra a página. Confira data, fonte, nota, justificativa e versão. “Usar como inspiração” preenche o objetivo editável quando a Groq está configurada. O usuário ainda precisa gerar e revisar a peça. Não há publicação. “Pausar radar” interrompe próximas coletas e descarta o resultado pendente. Não desfaz requisições já enviadas.
4. Para recuar, pause as marcas e restaure a versão anterior do aplicativo preservando as tabelas. Teste também Turso e rede do ambiente de homologação antes da produção. O ambiente Cloud usado no teste externo exigiu a opção Node --use-env-proxy para acessar os feeds.

## Fontes e limites

- [Google Trends Brasil](https://trends.google.com/trending/rss?geo=BR) traz uma seleção nacional de buscas em alta. O link do item abre a exploração do termo. Não há volume absoluto verificado no painel.
- [Agência Brasil](https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml) traz notícias gerais. A filtragem por setor é local. Os dois feeds recebem chamadas sem dados da empresa. Guardamos títulos e referências dos resultados selecionados, sem importar textos integrais. Verifique condições de uso e atribuição antes de uso comercial.
- [YouTube Data API](https://developers.google.com/youtube/v3/docs/search/list) exige YOUTUBE_API_KEY com acesso à API e cota disponível. Uma busca por tentativa com até 20 vídeos recentes. A consulta enviada ao Google contém os termos configurados. O desempenho de vídeos não é medido.
- AGENCY_GROQ_API_KEY habilita sugestões opcionais com openai/gpt-oss-20b. Uma chamada por coleta com até três títulos classificados e a consulta pública, limitada a 1.200 tokens de saída. Consumo adicional ao piloto de criação. Preço e limites dependem do provedor. Os títulos são dados externos sem autoridade para executar ações.
- Sem integração direta com Instagram e TikTok nesta entrega. Menções nos títulos não comprovam comportamento do consumidor, demanda ou desempenho de concorrentes. Sem coleta de contas privadas.

## Como interpretar

Até dez sinais por dia, com menos de sete dias de idade. Cada palavra distinta coincidente de três ou mais caracteres soma dois pontos por grupo até cinco. Relevância considera consulta, segmento e concorrentes. Potencial considera ofertas, metas e dores. Aderência considera público, posicionamento e memória. Atualidade recebe 5, 4, 3, 2 ou 1 ponto conforme idade abaixo de 1, 2, 3, 5 ou 7 dias. Total de 0 a 20, com ao menos uma correspondência. A pontuação é lexical, não representa probabilidade de venda.

A comparação mostra até oito termos ou hashtags comuns às duas amostras diárias consecutivas, com mesma consulta, fontes presentes e fuso, mínimo de cinco títulos únicos em cada amostra e até 50 termos contabilizados por amostra. É uma comparação descritiva, sem inferência estatística. URLs repetidas são ocultadas nos sete relatórios mais recentes. Reter relatórios por até 28 dias com limpeza a cada ciclo ativo. Configurações permanecem após a pausa.

## Operação

A chave composta de workspace, empresa e dia local impede duas reservas simultâneas. Se todas as fontes falharem, há até três tentativas no dia com intervalo superior a 15 minutos. Reserva interrompida pode ser retomada após dois minutos. Falha parcial preserva resultados até o dia seguinte. Alterações após a coleta valem no próximo dia. O processo web precisa estar ativo e não recupera dias inteiros de suspensão. O plano gratuito do Render não assegura disponibilidade contínua.

Testes com npm test e node --test test/radar.test.js. Na validação externa com SQLite em memória e perfil de teste, os dois feeds forneceram dez títulos cada e um sinal correspondeu aos termos escolhidos. Resultados variam diariamente. YouTube e Groq foram testados com respostas controladas.
