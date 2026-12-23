# Estúdio Criativo • Fase 4

## Fluxo manual

Após configurar [o piloto](marketing-piloto.md), abra Agência de Marketing IA, selecione a marca e salve um briefing. O campo de identidade pode incluir duas cores hexadecimais como #152942 e #F6B650. A primeira é o fundo e a segunda é o destaque. Na ausência delas, o estúdio sugere essa paleta. Confira sempre a identidade, os textos e os direitos antes de aprovar.

1. Use Estúdio Criativo para escrever a peça ou Adaptar no Estúdio Criativo em um texto aprovado da versão atual. Para começar por uma tendência, escolha Usar como inspiração no radar, gere e aprove o texto. O fluxo manual dispensa Groq.
2. Escolha Educativa, Promocional ou Remarketing. Essa classificação organiza a peça. Não cria públicos nem compra anúncios. O briefing textual orienta a IA da fase 2. Cada nova mensagem precisa de conferência humana.
3. Revise os quatro campos AIDA. Limites de 80, 140, 110 e 48 caracteres. Resuma textos antigos acima desses limites. Confira os nomes e as cores. O logo é opcional. O navegador reduz PNG ou JPEG de até 2 MB para PNG com até 240 × 100 pixels. O servidor verifica o PNG e normaliza o arquivo. Use ativos licenciados e com contraste suficiente.
4. Salve para ver as nove artes e o roteiro. Verifique legibilidade, acentos, eventuais caracteres sem suporte, preço, datas, chamada e destino HTTPS. Sem endereço a página usa uma chamada sem link. A aprovação interna vale para o conjunto e pode ser feita pelo próprio autor.
5. Aprovado o conjunto, baixe o ZIP ou renderize o MP4 separadamente. A página index.html é estática, sem formulário, rastreadores ou publicação. A revisão é uma nova peça ligada à anterior. Ela desativa a exportação anterior mesmo se for reprovada. Alterar o briefing também invalida exportações. Arquivos baixados anteriormente não podem ser recolhidos.

## Entregas e limites

- ZIP com post e quatro imagens de carrossel em 1080 × 1350, quatro Stories em 1080 × 1920, legenda, roteiro e página HTML. A primeira arte vertical pode servir de capa. Post combina atenção, desejo e ação. Legenda e sequência usam as quatro etapas.
- MP4 vertical H.264, 24 fps, 20 s, quatro cenas de cinco segundos, movimento suave, sem trilha ou locução. Verificar requisitos da plataforma antes da publicação.
- Composição tipográfica baseada em modelo gráfico, com logo opcional. Não há geração fotográfica, filmagem sintética, edição livre ou envio às redes sociais. A prévia permite ver as artes antes de aprovar. Avalie também o MP4 e a página exportada antes de usar.
- Cada versão registra autor, hora, briefing, campanha, origem, direitos declarados, conteúdo, decisão e revisor. A interface mostra as 20 mais recentes. O banco guarda as versões e logos até remoção administrativa. Defina retenção e backup antes de produção. Arquivos finais são recriados sob demanda. Não há armazenamento público de mídia.

## Operação

Aplique sobre as fases 2 e 3. Faça backup antes de iniciar. A migração aditiva 032.sql cria studio_pieces com chaves compostas. As rotas usam sessão, CSRF, MARKETING_ACCESS e vínculo ativo de gestor da marca. Para suspender o piloto, remova as autorizações e reinicie. Para recuar, volte ao aplicativo anterior preservando a tabela.

Execute npm ci com Node 24. Instale FFmpeg com libx264, FFprobe e DejaVu Sans. O Dockerfile inclui ffmpeg e fonts-dejavu-core. A instalação anterior do servidor sem esses pacotes deve ser atualizada. O processo precisa de armazenamento temporário gravável. Rode npm test e confira também o ambiente de homologação, o limite de tempo do proxy, Turso, carga, navegadores móveis e consumo de memória antes de implantar.

Uma exportação pesada por processo. Uma segunda recebe HTTP 429. Limites por usuário de 100 requisições e 12 POST por minuto. O codificador tem dois threads de vídeo e limite de 90 segundos. O diretório temporário é removido ao final, inclusive em falhas tratadas. Não há fila persistente nem retomada após reinício. O custo adicional é de CPU, memória, disco temporário e transferência. O estúdio não chama um novo serviço pago de mídia.

[Sharp](https://github.com/lovell/sharp) 0.35.6, Apache-2.0, com libvips e dependências nativas. [fflate](https://github.com/101arrowz/fflate) 0.8.4, MIT. [FFmpeg](https://ffmpeg.org/legal.html) com libx264 requer atenção à GPL do build e aos termos de distribuição de codecs. Preserve licenças e avisos das bibliotecas e fontes. O arquivo de dependências fixa cross-spawn em 7.1.2 para corrigir o alerta anterior. A auditoria npm não cobre pacotes do sistema.

### Build com proxy corporativo

O build normal usa docker build -t star90-studio:local . Caso a rede use uma autoridade certificadora privada, o Dockerfile aceita o certificado público PEM pelo segredo opcional do BuildKit. Execute docker build --secret id=npm_ca,src=/caminho/ca.crt -t star90-studio:local . O arquivo é montado somente durante npm ci. Não desative a validação TLS.
