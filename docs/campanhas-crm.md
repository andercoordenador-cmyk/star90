# Fase 8 — Campanhas e Inside Sales

## Piloto e impacto

1. Salve um backup restaurável do banco. A inicialização executa a migração 036, que cria marketing_campaigns e marketing_attribution, sem migrar contatos anteriores. Teste em cópia isolada antes de aplicar em produção.
2. Configure CRM_ENABLED=1 e MARKETING_ACCESS com o workspace, a empresa e o e-mail do gestor ativo. Use workspaces distintos para equipes comerciais independentes. O painel de marketing filtra por empresa, mas o Kanban continua permitindo aos gestores do workspace ver todos os seus leads. Nunca coloque empresas que exigem sigilo recíproco no mesmo workspace.
3. Em Agência de Marketing IA → Campanhas e Inside Sales, escolha um texto aprovado do briefing atual, um funil com entrada aberta, origem, meio e política HTTPS da empresa. Informe opcionalmente o gasto total em reais. Revise a finalidade do formulário, o CTA e a política antes de criar a campanha. A peça é apresentada como texto AIDA, sem redirecionamento para o link original.
4. MARKETING_CAPTURE=0 é o padrão. Ativar com 1 e reiniciar torna públicos **todos** os links elegíveis ainda não encerrados. Revise os registros antes. Copie o endereço do link para o canal escolhido. O UUID identifica a campanha. UTMs são descritivas e não substituem a associação no banco. Use links diferentes para canais diferentes.
5. Teste em janela anônima com dados autorizados. Confira origem e responsável no Kanban, alertas e histórico. Registre atendimento, proposta, negociação e ganho pelo CRM. Confirme MQL, SQL e pós-venda com evidência no detalhe da campanha. Confira Performance ao reabrir um ganho. Valide a pausa e o isolamento com uma segunda empresa e outro usuário.
6. Para suspender, use a pausa da empresa ou global. A revogação do acesso do criador, o arquivamento do funil ou a substituição da peça ou do briefing também bloqueia o link. Encerrar a campanha é definitivo. Para reverter a exposição geral, desligue MARKETING_CAPTURE e reinicie. Um retorno ao código anterior deve preservar tabelas e leads captados. Restaure backup somente com reconciliação das alterações posteriores.

## Critérios comerciais

- A primeira submissão válida por e-mail normalizado e empresa gera um lead sob responsabilidade do criador. Reenvios retornam a mesma confirmação e não alteram os dados, mesmo após perda. Outro e-mail pode representar a mesma pessoa. Não há conciliação retroativa com contatos externos, mensagens diretas, outros formulários ou oportunidades avulsas.
- A gravação é transacional. O funil de Inside Sales utiliza entrada configurada e modo humano. Regras internas habilitadas para novos leads e compatíveis com o canal site podem criar tarefas ou alertas. Não há envio de mensagens ou adesão a listas.
- O relatório reflete o estado na consulta, desde a criação. MQL vem da qualificação SDR ou confirmação do gestor. SQL exige aceite explícito após MQL. Atendimento usa contato registrado ou primeira resposta SDR. Proposta usa a etapa configurada, a etapa padrão ou a data de proposta. Negociação usa o identificador negotiation. Em funis personalizados, etapas com outros identificadores podem ficar ausentes. Ausência de registro não prova que a interação não ocorreu.
- Vendas e perdas seguem a classificação atual de cada etapa. O valor ganho soma somente final_cents das vendas vigentes. Se faltar um valor, a soma fica indisponível. Pós-venda exige registro após a última mudança para ganho. Conversão divide ganhos por leads. CPL divide o gasto declarado e fixo por leads. A origem declarada do link não comprova o canal de cada acesso. Não há contagem de cliques únicos, confirmação de caixa, ROI causal ou soma com lançamentos manuais.
- Os prazos reutilizam o Kanban. Sem configuração, os limites são 24 h para primeiro contato, 72 h para proposta na etapa configurada e 168 h para inatividade. Os avisos sugerem verificações, sem inferir causa ou superioridade estatística.

## Operação e privacidade

Sem novas dependências ou chamadas pagas. Há custo de armazenamento, consultas e tráfego do servidor. A leitura agrega o histórico da empresa e a página comercial lista todos os leads atribuídos. Meça latência e volume antes de ampliar o piloto. Não há validação de carga ou Lighthouse nesta entrega.

O formulário exige CSRF, campo antirrobô vazio e autorização de contato. O limite é de oito envios por IP em 15 minutos. A política fica vinculada por URL e a data do aceite é registrada. Preserve externamente a versão da política. A chave de deduplicação é pseudônima. Inclua atribuição, cadastro, histórico, tarefas e backups nos processos de retenção e atendimento aos titulares. Não inclua dados sensíveis nas evidências ou nos parâmetros de campanha.

Execute `node --test test/campaigns.test.js test/studio-login.test.js` e `npm test`. Os testes usam SQLite local e sessões HTTP de teste. Homologação em Turso e validação de permissões reais ainda são necessárias antes da implantação.
