# Auditoria de performance do STAR 90

## Escopo do primeiro incremento

O CRM e o SDR foram desativados por decisão do usuário. A etapa atual cobre a página inicial, a página do Método, login e a navegação móvel das áreas administrativa e do cliente. A Biblioteca de Agentes permanece no endereço independente e os fluxos de negócio continuam no servidor existente.

## Arquitetura e diagnóstico

- Node.js 24, Express e HTML renderizado no servidor. Os arquivos estáticos de CSS e JavaScript ficam em `public/`. Não há bundler de frontend nem pipeline de tree shaking no projeto.
- SQLite no ambiente local e libSQL/Turso no serviço hospedado. As sessões, migrações e filas usam o banco. Análises, processamento de agentes e integrações têm caminhos próprios. O CRM e o worker do SDR só são carregados com a configuração explícita.
- As páginas públicas baixavam o CSS e o JavaScript completos do chat mesmo sem interação. O menu administrativo e o menu do cliente empilhavam a navegação acima do conteúdo em telas estreitas.

## Alterações

O botão do chat permanece disponível no primeiro carregamento. O código e o estilo completos são buscados no primeiro clique. O script trata falha temporária de CSS e permite nova tentativa. A abertura mantém o foco no campo de mensagem e Escape fecha a conversa. Não houve alteração nas rotas ou consentimento do chat.

O portal abre com o menu recolhido até 820 px. O botão abre a navegação em sobreposição e move o foco ao primeiro link. Escape fecha o menu e devolve o foco ao botão. No desktop o controle de recolher permanece disponível. Foi corrigido também o destino do link Início nas páginas públicas para usuários limitados à Biblioteca quando o CRM está desligado.

## Medição local

Chromium com Playwright. Mesmos endpoints, credenciais de teste, dimensões e condições do navegador por versão. Uma visita medida por página. Em /admin e /cliente a medição ocorre depois do login, com os recursos já visitados durante o redirecionamento. Bytes correspondem ao corpo codificado informado por Navigation e Resource Timing. A contagem inclui o documento. Não compõe métricas de produção.

| Rota | Largura | Requisições antes → depois | Bytes antes → depois | TTFB antes → depois | LCP antes → depois |
|---|---:|---:|---:|---:|---:|
| / | 1440 | 9 → 8 | 46.735 → 40.039 | 42 → 17 ms | 372 → 316 ms |
| /metodo | 390 | 8 → 7 | 55.121 → 49.022 | 14 → 25 ms | 376 → 292 ms |
| /entrar | 390 | 7 → 7 | 42.511 → 42.917 | 10 → 43 ms | 316 → 372 ms |
| /admin | 1440 | 8 → 8 | 28.177 → 28.177 | 6 → 6 ms | 76 → 68 ms |
| /cliente | 390 | 8 → 8 | 22.565 → 22.994 | 4 → 5 ms | 48 → 56 ms |

A redução de bytes aparece nas rotas com chat. Os tempos de um único carregamento variaram e não sustentam uma conclusão sobre LCP ou TTFB. Login e cliente receberam alguns bytes adicionais de estilo e marcação compartilhados. Nenhuma dependência foi instalada ou removida.

## Validação e próximos incrementos

- Suíte do projeto com 20 testes.
- Chromium autenticado com perfil administrativo e perfil de cliente de demonstração. Testes de abertura e fechamento do menu, ausência de extravasamento horizontal, foco do chat e nova tentativa após falha do CSS.
- O Lighthouse não estava instalado no ambiente e não havia versão disponível em cache. Pontuações Lighthouse, INP e CLS de campo, carga com agentes simultâneos e medições de produção ainda precisam ser obtidos.
- A sequência recomendada é medir páginas internas de agenda, financeiro e agentes com mais dados, atacar as consultas dominantes e evoluir o design system por rota. Validar autenticação e isolamento dos fluxos afetados a cada incremento.
- Alterações restritas à branch. O rollback pode ser feito revertendo o commit, sem migrações ou alterações no banco.
