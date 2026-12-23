# STAR 90 • Instagram para marketing

## O que está disponível

A Fase 5 adiciona a tela Instagram em Agência de Marketing IA. Esta tela mantém o fluxo manual. A Fase 6 acrescenta o [calendário editorial](calendario-editorial.md). O vínculo usa Instagram Login, sem senha no STAR 90. As tabelas, os estados de OAuth, a rota de retorno e as credenciais cifradas de marketing ficam separados dos canais de atendimento. O serviço não solicita acesso a mensagens nem altera assinaturas de webhooks. Se o mesmo aplicativo Meta atender marketing e SDR, alterações de permissões no provedor podem afetar ambos.

O código está pronto para teste controlado. Nenhuma conta real foi conectada ou publicação efetuada na validação local. Os testes usam respostas controladas do provedor, PNG e MP4 renderizados localmente, JPEG e servidor HTTP temporário para a entrega da mídia.

## Preparação da homologação

1. Use uma instância HTTPS isolada e um banco separado. Antes de iniciar, faça backup. A migração aditiva 033.sql cria ig_auth_requests, ig_accounts, ig_posts e ig_events. Requer o código das fases anteriores, Node 24, FFmpeg e Sharp. Não há nova dependência npm nesta fase.
2. Configure [o acesso da empresa](marketing-piloto.md) com MARKETING_ACCESS. Use workspace, empresa e gestor autorizado específicos. CRM_ENABLED pode continuar desligado. Verifique o perfil profissional da conta Instagram de teste e o acesso do usuário no painel do aplicativo.
3. Configure APP_URL com a origem HTTPS pública da instância, sem subdiretório. Na ausência dela o servidor considera RENDER_EXTERNAL_URL. Configure SESSION_SECRET forte, cookies seguros e TRUST_PROXY conforme o proxy. Cadastre no painel Meta a URI exata substituindo o domínio de exemplo.

       https://seu-dominio.example/admin/agentes/marketing/instagram/callback

4. Em segredos do servidor configure META_INSTAGRAM_APP_ID, META_INSTAGRAM_APP_SECRET e SDR_TOKEN_KEY de 64 dígitos hexadecimais. META_TOKEN_KEY é a alternativa já aceita pelo SDR. Nunca substitua uma chave existente sem migrar as credenciais que dependem dela. A cifra AES-256-GCM vincula o token ao workspace, empresa, finalidade e ID profissional. O ambiente pode fixar META_GRAPH_VERSION, com padrão v27.0. Não salve tokens em repositórios, chamados ou capturas. Filtre URLs de callback, mídia e tráfego de troca de credenciais nos registros de proxy e observabilidade.
5. Verifique nível de acesso, App Review, requisitos comerciais, política de privacidade e mecanismo de exclusão de dados no painel Meta antes de atender clientes externos. A aprovação do aplicativo não foi verificada. Não conceda escopos além dos necessários.

| Escopo | Uso |
|---|---|
| instagram_business_basic | Identificação da conta profissional |
| instagram_business_content_publish | Preparar e publicar mídia, se selecionado |
| instagram_business_manage_insights | Consultar indicadores de mídia, se selecionado |

## Vínculo e credenciais

No menu da empresa abra Instagram, digite o usuário esperado e selecione os escopos. O navegador vai para o Instagram. O retorno exige a mesma sessão e gestor, state de uso único e prazo de dez minutos. Confirme o usuário mostrado após o retorno. Cada empresa mantém uma conta e cada ID profissional só pode pertencer a uma empresa. Para trocar de conta é necessário desconectar primeiro.

O prazo exibido vem da Meta. A renovação manual aparece após 24 horas, enquanto o token for válido. Depois da expiração é preciso autorizar novamente. Revogação externa pode invalidar um token antes do prazo exibido. Desconectar remove a credencial local, invalida tentativas de vínculo e cancela preparos pendentes. Não cancela uma publicação já enviada nem exclui o histórico. Para revogar o aplicativo no provedor, avalie antes o impacto no SDR. Para trocar a chave, planeje conjuntamente a migração ou reconexão dos canais que usam a mesma chave.

## Teste de publicação com autorização explícita

O padrão MARKETING_IG_PUBLISH=0 impede o preparo, a entrega de mídia e novos envios. Ative 1 e reinicie somente na homologação autorizada para testar a publicação. A configuração vale para toda a instância. O consentimento OAuth por conta, o acesso por empresa e as confirmações na tela continuam obrigatórios.

1. Aprove uma versão no [Estúdio](estudio.md). Confira texto, destino, legibilidade, direitos, identidade e divulgação do uso de IA. A tela lista até 20 peças correntes. Escolha imagem, carrossel de quatro itens, Reel ou um Story individual. O piloto restringe Stories a contas Business. Verifique se está na conta correta antes de preparar.
2. Preparar envia à Meta links temporários para os arquivos. Essa ação não chama media_publish. A conta e a peça são revalidadas. A API recebe JPEG para imagens ou MP4 H.264 vertical para Reel. A legenda é a composição AIDA, exceto nos Stories. A declaração de IA é informada pelo operador.
3. Consulte o processamento manualmente, com intervalo de um minuto e até cinco consultas por etapa. Um carrossel aguarda todos os itens antes do contêiner pai. Só avance quando a Meta retornar FINISHED. Se o preparo falhar, confira os registros sem dados sensíveis, permissões, formatos e acesso externo às mídias. Cancele preparos travados antes de gerar outros.
4. Revise a peça vinculada, digite o usuário de destino e marque a autorização imediata. Publicar agora gera uma postagem real. Confirme o ID e a publicação visível na conta de teste. Uma atualização da página não reenvia a solicitação.
5. Em falha de conexão após o envio, o histórico sinaliza o resultado incerto e bloqueia nova tentativa para a mesma combinação de empresa, conta, peça e formato. Consulte o contêiner. PUBLISHED confirma a publicação, mas pode não recuperar o ID. Se a dúvida persistir, confira o Instagram e mantenha o bloqueio até conciliar. Não crie uma nova versão só para contornar esse bloqueio.
6. Atualizar métricas consulta views, reach, total_interactions e outros campos conforme o formato. Consulte [Performance e PDCA](performance.md). A última coleta válida fica salva com horário. Ausências não viram zero. A disponibilidade depende da conta, tipo de conteúdo, versão e prazo da API. Este conjunto não determina atribuição de vendas.
7. Ao terminar os testes, desligue MARKETING_IG_PUBLISH e reinicie. Se for necessário recuar, volte ao aplicativo anterior, mantenha os registros de auditoria, revise publicações pendentes e assegure a retenção ou remoção segura de tokens e backups.

## Operação e limites

- Cada mídia usa um endereço aleatório com acesso por posse da URL. Qualquer pessoa com esse link pode ler o arquivo enquanto estiver válido. A validade máxima é de 20 minutos. O servidor verifica autorização e estado no acesso. Não divulgue os links. Não use materiais privados ou sem direitos de publicação.
- A entrega exige serviço ativo e acessível pela Meta. A partir da Fase 6, as mídias temporárias ficam no banco com limite de 48 MiB e validade de até 20 minutos. Homologue a entrega antes de habilitar agendamentos.
- Limite local conservador de dez preparos por conta em 24 horas, incluindo falhas e cancelamentos. A Meta pode impor limites adicionais. Uma publicação confirmada ou incerta permanece reservada. Versões diferentes com o mesmo conteúdo não são deduplicadas. O histórico exibe as 30 últimas tentativas por empresa. Defina retenção, exclusão e revisão periódica de acessos antes da implantação.
- Custos dependem da hospedagem, processamento, tráfego e banco. Sem contratação, alteração de orçamento ou compra de mídia. Agendamento, modos de autonomia, pausa geral e renovação automática estão descritos no guia da Fase 6.
- Execute npm test. Para validar apenas o conector, use node --test test/ig.test.js. Antes de produzir, valide também o fluxo real com Meta, Turso, reinício, expiração, permissões, restrições de conta e rede. O ambiente local não cobre App Review, políticas externas ou comportamento do proxy real.

## Referências oficiais consultadas

- [Business Login e tokens](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login/)
- [Identificação da conta](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started)
- [Publicação de conteúdo](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/content-publishing/)
- [Requisitos dos formatos e contêineres](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media)
- [Instagram Insights](https://developers.facebook.com/documentation/instagram-platform/insights)
