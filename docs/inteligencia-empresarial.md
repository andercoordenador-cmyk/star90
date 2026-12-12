# Inteligência empresarial STAR 90

## Auditoria inicial

A revisão partiu da revisão `f6a3375` do repositório STAR 90. O portal usa Express, sessões persistentes e páginas renderizadas no servidor. O banco local usa SQLite e o ambiente publicado pode usar Turso/libSQL. O banco aplica migrações SQL na inicialização.

O portal já oferece Empresas, Projetos, Contatos, Documentos, Reuniões, Financeiro e indicadores de acompanhamento. O CRM tem workspaces, papéis, empresas, contatos e oportunidades com histórico. Cada empresa do CRM pode apontar para um projeto do portal. A integração com Fathom consulta reuniões pelo administrador autorizado. A agenda usa Google, a área de cobrança usa Asaas e o portal já tem recursos de OpenAI, Groq, vídeo, suporte e automações comerciais. A camada de inteligência reutiliza o cadastro do CRM, sem ativar CRM, SDR ou automações de prospecção.

| Origem | Disponibilidade | Resultado |
| --- | --- | --- |
| Código e migrações do STAR 90 | Checkout privado acessível | Estrutura, pontos de integração e controles de acesso revisados |
| Banco publicado do STAR 90 | Conexão indisponível neste ambiente | Sem inspeção de registros reais ou aplicação de migração |
| Projetos do ChatGPT | Navegador compartilhado sem sessão na verificação anterior | Nomes dos projetos e empresas indisponíveis |
| Documentos, históricos e transcrições autorizados | Sem arquivos empresariais fornecidos neste ambiente | Zero empresas identificadas ou importadas |

As empresas de demonstração do código e as fichas geradas em testes são dados fictícios.

## Operação

Abra **Empresas → Inteligência empresarial** com uma conta de administração do portal. A rota usa o workspace da AM Consultoria e respeita a separação das contas do cliente e das contas restritas ao CRM. Um cadastro histórico cria uma empresa no CRM sem abrir projeto ou conta de cliente. A classificação requer escolha do administrador. Antes de salvar, a ficha confere CNPJ e nome normalizado contra o cadastro, inclusive o CNPJ legado do portal. A busca também aceita nome do empresário e contatos já vinculados.

Registre a origem e a referência da autorização ao importar. Cole um histórico ou envie PDF textual, TXT, Markdown ou CSV UTF-8. O importador guarda o texto extraído e o nome do arquivo, vinculados à ficha. PDF de imagem e XLSX exigem conversão prévia. O portal mantém seu fluxo de documentos originais e o módulo oferece um link para os documentos do projeto vinculado. O painel usa a próxima videochamada do projeto existente. O histórico consultivo decorre das fontes importadas e pode complementar as reuniões do portal.

Os oito pilares têm quatro critérios observáveis de 25 pontos. Um critério sem evidência mantém o pilar em avaliação. A nota geral aparece depois da avaliação dos oito pilares. O plano gera seis ações iniciais distribuídas entre os três períodos de 30 dias. Revise prazos e responsáveis antes de usar o plano. A conclusão requer responsável e evidência da mesma ficha. Os indicadores ficam organizados por período, com unidade e fonte. Registre faturamento e ticket médio como séries de indicadores.

A biblioteca recebe aprendizados generalizados, evidência anonimizada e referência da autorização. A revisão humana antes de publicar deve cobrir identificadores diretos e combinações que possam identificar uma empresa. As fichas exibem os aprendizados do segmento. O assistente pode usar esse material para sugerir estratégias, com referência à biblioteca.

## Ativação do assistente consultivo

Configure `COMPANY_INTELLIGENCE_AI=1` e `OPENAI_API_KEY` depois de validar a política de tratamento e os contratos aplicáveis. `OPENAI_MODEL` é opcional. Registre autorização específica para processar cada fonte na OpenAI e a referência da autorização da consulta. O contexto inclui os trechos dessas fontes, indicadores vinculados, resumos de ações em aberto e biblioteca anonimizada. O servidor usa `store: false`, registra a referência da autorização e os IDs das fontes consultadas. O provedor possui controles próprios de retenção.

As respostas têm fatos, hipóteses e recomendações. O servidor valida se as referências devolvidas pertencem ao contexto autorizado. As recomendações exigem revisão do consultor antes de orientar uma decisão.

## Validação e continuidade

Execute `npm ci` e `npm test` em um ambiente isolado. Os testes cobrem a área administrativa, busca, cadastro sem projeto, deduplicação, preservação da classificação, edição, isolamento de fontes, rejeição de upload sem CSRF válido, extração textual de PDF, plano, evidência de conclusão, métricas, biblioteca e exportação em PDF.

Antes de publicar, valide a migração em uma cópia autorizada de homologação do Turso e faça um piloto com fontes cuja autorização esteja registrada. Para a evolução, priorize a revisão por campo das divergências de importação, o suporte a OCR e XLSX e testes de qualidade das respostas com perguntas reais e fontes autorizadas.
