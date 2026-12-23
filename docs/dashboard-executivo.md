# Fase 9 — Dashboard executivo

Abra Agência de Marketing IA → Dashboard executivo. A rota GET `/admin/agentes/marketing/executivo?workspace=...&company=...&days=30&hours=24` exige sessão, perfil de gestor ativo e autorização MARKETING_ACCESS para a empresa. A resposta é privada e sem cache. Sem CRM_ENABLED, ficam disponíveis Instagram, relatórios declarados e análises da empresa.

## Leitura

- Selecione 7, 30 ou 90 dias corridos de 24 horas, contados a partir da consulta. O período anterior tem a mesma duração e exclui o instante de início do atual. O horário exibido usa o fuso do workspace.
- O CRM agrupa campanhas pela criação. Cada grupo mostra o estado atual de todos os leads atribuídos, inclusive os captados depois da janela de criação. Campanhas mais antigas tiveram mais tempo de exposição. Reabrir uma venda muda o acumulado. Para apurar caixa ou vendas por data de fechamento, consulte o financeiro.
- Investimento soma gastos integrais declarados nas campanhas. Qualquer gasto ausente torna o total e o CPL indisponíveis. Valor ganho soma valores finais dos negócios ganhos. Um valor final ausente impede a soma. Conversão divide vendas por leads. CPL divide investimento por leads. O painel usa traço para lacunas e divisores nulos.
- Instagram considera as publicações do período entre as 100 mais recentes da empresa. A janela após publicação pode ser de 24 h, 72 h, 7 ou 30 dias. A mediana usa interações divididas pelo alcance de cada peça com leitura válida. Amostras abaixo de três peças são sinalizadas. A comparação descritiva não identifica causalidade.
- O faturamento informado e o ROI são exibidos por publicação conforme o último lançamento da equipe. ROI = (margem antes do marketing − custo total de aquisição) / custo total de aquisição. Evite somar relatórios que compartilham vendas. Não há conciliação bancária.
- O plano é recalculado por regras ao abrir a página. A recomendação de IA é a última análise PDCA gerada para a empresa no período, com os filtros originais. Abrir o painel não envia dados, executa ações, altera orçamento ou consome créditos de IA.

## Homologação e reversão

Sem migração, dependência nova ou variável adicional. Aplicar sobre a Fase 8. Testar a alternância entre duas empresas, a ausência de CRM e de dados, o acesso negado, as quatro janelas e o comportamento móvel das tabelas. Validar latência com volume representativo no Turso, pois o painel consulta o histórico da empresa e as atribuições comerciais. Medir Lighthouse antes da implantação. Para reverter, restaurar a versão anterior da aplicação e CSS. Nenhum dado precisa ser apagado.

Testes locais com `npm test`. Os testes direcionados estão em `test/campaigns.test.js`, `test/performance.test.js` e `test/studio-login.test.js`.
