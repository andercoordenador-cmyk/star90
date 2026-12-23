# STAR 90 • Calendário editorial e automações

## Antes de ativar

A Fase 6 estende as fases 2 a 5. A migração aditiva 034.sql grava políticas, calendário, pausas, vínculo de rascunhos e mídias temporárias. Não adiciona dependência npm. Faça backup antes de iniciar. Use uma base separada, APP_URL HTTPS e conta profissional de teste autorizada. Siga os guias de [acesso por empresa](marketing-piloto.md), [radar](radar.md), [estúdio](estudio.md) e [Instagram](instagram-marketing.md).

| Configuração | Efeito |
|---|---|
| MARKETING_SCHEDULER=0 | Padrão. Desliga o processamento editorial, rascunhos diários e renovação agendada. O radar configurado separadamente e a limpeza de mídia continuam. |
| MARKETING_IG_PUBLISH=0 | Padrão. Bloqueia preparo, entrega de mídia e envio à Meta. |
| MARKETING_PAUSED=1 | Trava geral do servidor. Prevalece sobre os botões de retomada. |
| MARKETING_OPERATORS | E-mails separados por vírgula que podem pausar ou retomar todas as empresas. Também precisam de acesso ao painel de uma marca. Vazio por padrão. |

Alterar variáveis de ambiente exige reinício. A pausa pelos botões é persistente e consultada pelo servidor. O piloto assume uma instância continuamente ativa. O serviço web gratuito pode suspender o processamento. O código não garante execução em horário exato. Não ativar em produção antes de homologar infraestrutura, Turso e os serviços externos.

## Como usar

Em Agência de Marketing IA, selecione a empresa e abra Calendário editorial. Também é possível usar Agendar esta peça no Estúdio Criativo. A primeira tela mostra os próximos sete dias, agenda, pendências e as 30 entradas de histórico mais recentes por data planejada.

| Modo | Decisão do gestor | Comportamento do servidor |
|---|---|---|
| Manual | Define lembrete e registra a conclusão | Não prepara nem envia a peça pelo calendário. A publicação manual da Fase 5 continua disponível conforme a configuração. |
| Semiautomático | Autoriza o agendamento e aprova separadamente a peça, conta e horário | Aguarda aprovação específica antes de preparar. O prazo de aprovação termina no horário marcado. |
| Automático | Seleciona uma peça já aprovada no Estúdio, formato, conta, horário, divulgação de IA e classificação de sensibilidade | Prepara, consulta a Meta e publica sem nova confirmação se a peça for declarada não sensível. Se houver dúvida, exige a mesma aprovação adicional do modo semiautomático. |

O sistema não escolhe sozinho quais peças publicar. A classificação de sensibilidade é responsabilidade do gestor e inicia em “Sim ou em dúvida”. O mesmo gestor pode aprovar. Mudanças de peça ou briefing tornam o agendamento inelegível. Para alterar horário ou conta, cancele o item e crie outro. A troca de modo cancela pendências de envio, preservando lembretes manuais. Desconectar o Instagram desativa as rotinas editoriais vinculadas e cancela agendamentos de envio.

### Fluxo diário de conteúdo

Com o radar ativo, a chave Groq configurada e consentimento explícito em Autonomia e frequência, o servidor pode criar um rascunho AIDA por empresa e dia local a partir do primeiro sinal classificado. O resultado passa pelos agentes e permanece para revisão ou bloqueio. Não cria aprovação de arte automaticamente. A opção usa a versão atual do briefing. Salvar novo briefing exige renovar a autorização de geração diária. São até quatro chamadas Groq por tentativa, dentro da cota de dez gerações do workspace em 24 horas. A tentativa diária é registrada mesmo se o provedor falhar. O radar possui configuração e consumo próprios.

A renovação opcional do token requer conta autorizada e credencial válida, com pelo menos 24 horas de idade e menos de sete dias restantes. Há uma tentativa por dia. Confira o vencimento no painel do Instagram e reautorize em caso de falha.

### Horários e controles

- O fuso vem do workspace. O servidor transforma o horário local em um instante e preserva o fuso utilizado. Datas inexistentes e horários ambíguos são recusados.
- O horário sugerido usa a preferência local, os compromissos da agenda, a frequência e os envios recentes. Não é uma previsão de desempenho. O piloto admite de 10 minutos a 90 dias de antecedência.
- Controles sugeridos de três envios a cada 24 horas e intervalo de 60 minutos. Após a configuração, são permitidos de 1 a 10 envios e intervalos de 15 a 1.440 minutos. Envios manuais também contam. Continua valendo o teto de dez preparos por conta em 24 horas da Fase 5. Os limites da Meta são adicionais.
- O processo verifica a fila 30 segundos após cada ciclo. O preparo pode começar dez minutos antes do horário, enviando a mídia à Meta. A publicação não ocorre antes do horário. Após dez minutos de atraso o item expira. A reserva de processamento dura quatro minutos. Uma preparação interrompida antes de registrar o contêiner exige revisão e novo agendamento. Contêineres registrados podem ser retomados após reinício.
- O servidor revalida atores, vínculo, versão, permissão, estado e frequência. O envio fica reservado antes da chamada externa. Se a confirmação se perder, não há reenvio automático. Consulte o histórico do Instagram e confira a conta antes de decidir. Uma confirmação recuperada sem ID continua sem métricas por mídia.
- Suspender automações interrompe novas etapas da agência, inclusive radar, rascunhos diários, renovação agendada, acesso às mídias e publicações. Não desfaz uma solicitação já transmitida. Não interfere nas filas comerciais do SDR nem impede edição manual. A retomada pode liberar envios ainda dentro da tolerância. Confira a agenda antes de retomar.

### Dados e operação

A mídia temporária passa a usar o banco em blocos de 256 KiB, até 48 MiB por base. Endereços de acesso por posse permanecem válidos por no máximo 20 minutos. O banco guarda o hash da chave. A mídia é eliminada após envio ou na limpeza de expirados. Com o serviço desligado os dados podem persistir até a retomada. Evite registrar URLs e inclua cópias de segurança e dados temporários na política de retenção. A nova persistência aumenta leituras, gravações e tráfego do banco. Não há estimativa de custo sem volume e plano do provedor.

## Homologação e reversão

1. Comece com os dois controles de envio desligados. Valide login, CSRF, marca, lembrete, fuso e pausa. Execute npm test. A suíte específica usa node --test test/editorial.test.js.
2. Na homologação autorizada, conecte uma conta de teste e valide MARKETING_SCHEDULER=1 antes de ativar o envio. Confira a agenda e remova compromissos indesejados. Com MARKETING_IG_PUBLISH=1 a operação pode publicar conteúdo real.
3. Homologue aprovação, pausa durante preparo, reinício, falhas parciais, expiração, revogação de acesso e consulta ao provedor. Verifique capacidade do banco, limpeza, restauração, horários e custo. Os testes locais usam SQLite, renderização real e respostas simuladas da Meta e da Groq.
4. Para recuar, suspenda as automações, desligue ambos os controles e confira solicitações já enviadas. Cancele horários pendentes antes de voltar à versão anterior. Mantenha as tabelas de auditoria e trate a expiração das mídias. A Fase 5 isolada não interpreta as pausas da Fase 6.
