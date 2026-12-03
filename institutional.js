import {starIntro,starIntroStyle} from './star-intro.js';
import {cycleModules,cycles,modules,officialMilestones} from './method.js';
import {esc,form,intakeAiNotice,publicTransitionAssets,salesChatAssets,salesChatWidget} from './view.js';

const site='https://grupoamconsultoria.com.br';
const title='Grupo AM Consultoria | Gestão Comercial e Metodologia STAR 90';
const description='Estruture sua área comercial, conquiste novos clientes e desenvolva uma operação comercial preparada para crescer com o Grupo AM Consultoria e a metodologia STAR 90.';
const logo='<img src="/marca-01.webp" width="850" height="177" alt="Anderson Magalhães | Método STAR Comercial">';
const portrait='/anderson-magalhaes.webp';
const instagram='https://www.instagram.com/anderson.coordenador/';
const whatsapp=()=> {
 const configured=process.env.SALES_CHAT_WHATSAPP?.trim();
 return 'https://wa.me/'+(/^\d{10,15}$/.test(configured||'')?configured:'5511951183459');
};
const nav=[
 ['#inicio','Início'],['#sobre','Sobre'],['#consultoria','Consultoria'],
 ['#metodologia','Metodologia STAR 90'],['#diagnostico','Diagnóstico'],
 ['#ferramentas','Ferramentas'],['#conteudos','Conteúdos']
];
const focus=['Gestão comercial','Estratégia','Consultoria','Crescimento empresarial'];
const differentiators=[
 ['Metodologia STAR 90','Plano de ação comercial em 90 dias.'],
 ['Gestão comercial estratégica','Pessoas, processos e indicadores.'],
 ['Crescimento com previsibilidade','Uma rotina para acompanhar o que avança.']
];
const pain=[
 ['Falta de previsibilidade','Sua empresa tem dificuldade para estimar quanto vai vender nos próximos meses.'],
 ['Dependência do empresário','As decisões e os resultados comerciais passam pelo dono.'],
 ['Equipe comercial sem direção','Os vendedores trabalham sem metas claras, processos ou acompanhamento.'],
 ['Dificuldade para conquistar clientes','As oportunidades dependem de indicações ou contatos espontâneos.'],
 ['Ausência de indicadores','Faltam dados comerciais confiáveis para tomar decisões.'],
 ['Processos desorganizados','Cada pessoa atende, registra e acompanha as negociações de um jeito.']
];
const services=[
 ['Consultoria comercial estratégica','Identifique os gargalos do funil e escolha a primeira prioridade com a equipe.'],
 ['Estruturação de equipes comerciais','Defina papéis, responsabilidades e a rotina de acompanhamento dos vendedores.'],
 ['Aquisição de novos clientes','Organize a prospecção, os canais de entrada e os critérios para qualificar oportunidades.'],
 ['Desenvolvimento de lideranças','Prepare o gestor para conduzir revisões e acompanhar os compromissos da equipe.'],
 ['Gestão de indicadores e metas','Escolha o que medir e acompanhe a evolução com uma linha de base.'],
 ['Processos e playbooks comerciais','Documente as etapas do atendimento, os critérios de avanço e os próximos passos.'],
 ['Planejamento comercial','Estabeleça prioridades, donos e prazos para tirar o plano do papel.']
];
export const revenueRanges=['Até R$ 30 mil','De R$ 30 mil a R$ 100 mil','De R$ 100 mil a R$ 300 mil','Acima de R$ 300 mil','Prefiro informar depois'];
const icons=[
 '<path d="M5 19V5m0 14h14M8 15l4-4 3 2 4-6"/>',
 '<path d="M4 9h16M4 15h16M9 4v16m6-16v16"/><circle cx="9" cy="9" r="1"/><circle cx="15" cy="15" r="1"/>',
 '<path d="M12 20S7 16.6 7 10l5-5 5 5c0 6.6-5 10-5 10Z"/><path d="m10 12 1.5 1.5L14 11"/>'
];
const icon=index=>`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[index%icons.length]}</svg>`;
const menu=()=>nav.map(([url,label],i)=>`<a href="${url}"${i===0?' aria-current="page"':''}>${label}</a>`).join('');
const contactButton=(label='Conversar com especialista')=>`<a class="button" href="${whatsapp()}">${label}</a>`;

function renderDiagnostic(csrf,leadId,values){
 const value=key=>esc(typeof values[key]==='string'?values[key]:'');
 const field=(key,label,autocomplete,attributes='')=>`<label>${label}<input name="${key}" value="${value(key)}" autocomplete="${autocomplete}" required maxlength="120" ${attributes}></label>`;
 return form('/contato#diagnostico',`<input type="hidden" name="id" value="${esc(leadId)}"><input type="hidden" name="source" value="institucional">
  <div class="honey" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>
  <div class="am-fields">
   ${field('name','Nome','name')}${field('company','Empresa','organization')}${field('segment','Segmento','off')}
   <label>WhatsApp com DDD<input name="phone" type="tel" inputmode="tel" autocomplete="tel" value="${value('phone')}" required minlength="10" maxlength="30"></label>
   ${field('email','E-mail profissional','email','type="email"')}
   <label>Faixa de faturamento mensal<select name="revenueRange" required><option value="">Selecione uma opção</option>${revenueRanges.map(range=>`<option${range===values.revenueRange?' selected':''}>${range}</option>`).join('')}</select></label>
  </div>
  <label>Principal desafio comercial<textarea name="challenge" rows="4" minlength="8" maxlength="2000" required>${value('challenge')}</textarea></label>
  <p class="am-form-note" id="am-privacy-note">Usaremos os dados para avaliar seu desafio e entrar em contato sobre esta solicitação. Evite incluir documentos ou dados sensíveis.</p>
  ${intakeAiNotice()}
  <label class="am-consent"><input type="checkbox" name="privacy" value="on" required${values.privacy==='on'?' checked':''}><span>Li a <a href="/privacidade">Política de privacidade</a>.</span></label>
  <button class="button" type="submit" aria-describedby="am-privacy-note">Quero meu diagnóstico comercial</button>`,csrf,'am-form');
}

export function institutionalPage(csrf,leadId,{notice='',values={},showIntro=true}={}){
 const schema={'@context':'https://schema.org','@type':'ProfessionalService',name:'Grupo AM Consultoria',url:site+'/',logo:site+'/marca-01.webp',image:site+portrait,founder:{'@type':'Person',name:'Anderson Magalhães'},sameAs:[instagram]};
 return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>${title}</title><meta name="description" content="${description}"><link rel="canonical" href="${site}/">
 <meta property="og:type" content="website"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:url" content="${site}/"><meta property="og:image" content="${site}${portrait}"><meta property="og:locale" content="pt_BR">
 <script type="application/ld+json">${JSON.stringify(schema)}</script><link rel="icon" type="image/png" href="/am-favicon.png">
 <link rel="stylesheet" href="/style.css?v=4"><link rel="stylesheet" href="/action-buttons.css?v=5"><link rel="stylesheet" href="/star90-theme.css?v=1"><link rel="stylesheet" href="/entry.css?v=12">
 <script src="/institutional.js?v=1" defer></script>${publicTransitionAssets}${showIntro?starIntroStyle:''}${salesChatAssets}</head>
 <body class="am-home">${showIntro?starIntro():''}<a class="skip" href="#inicio">Ir ao conteúdo</a>
 <header class="am-header"><div class="am-wrap am-nav-shell"><a class="am-brand" href="/" aria-label="Grupo AM Consultoria, início">${logo}</a>
   <nav class="am-nav" aria-label="Principal">${menu()}</nav>
   <div class="am-nav-contact">${contactButton()}</div>
   <details class="am-mobile-menu"><summary>Menu</summary><nav aria-label="Principal no celular">${menu()}<a href="/entrar">Área do cliente</a>${contactButton()}</nav></details>
 </div></header>
 <main id="inicio" tabindex="-1">
 <section class="am-hero" aria-labelledby="am-title"><div class="am-ambient" aria-hidden="true"></div>
  <div class="am-wrap am-hero-grid">
   <div class="am-copy"><ul class="am-tags" aria-label="Áreas de atuação">${focus.map(label=>`<li>${label}</li>`).join('')}</ul>
    <h1 id="am-title">O arquiteto do <em>crescimento.</em><br>Transformando empresas em <em>negócios de alta performance.</em></h1>
    <p>Ajudamos empresários a estruturarem suas operações comerciais, conquistarem novos clientes e construírem negócios com processos, previsibilidade e crescimento sustentável.</p>
    <ul class="am-differentials">${differentiators.map(([heading,detail],i)=>`<li><span class="am-icon">${icon(i)}</span><span><strong>${heading}</strong> <span>${detail}</span></span></li>`).join('')}</ul>
    <div class="am-actions">${contactButton()}<a class="button am-outline" href="#diagnostico">Fazer diagnóstico comercial</a></div>
   </div>
   <figure class="am-portrait"><img src="${portrait}" width="820" height="865" fetchpriority="high" alt="Anderson Magalhães, consultor comercial">
    <figcaption><strong>Anderson Magalhães</strong><span>Especialista em gestão comercial</span></figcaption>
    <ul class="am-portrait-notes">${['Estratégia e crescimento','Metodologia STAR 90','Desenvolvimento empresarial'].map((label,i)=>`<li>${icon(i)}${label}</li>`).join('')}</ul>
   </figure>
   <button class="am-motion" type="button" hidden>Pausar movimento</button>
  </div>
 </section>
 <section class="am-section am-position" aria-labelledby="am-position-title"><div class="am-wrap am-split">
  <h2 id="am-position-title">Sua empresa precisa crescer sem depender exclusivamente de você.</h2>
  <div><p>Muitos empresários têm bons produtos e equipes comprometidas, mas ainda enfrentam dificuldades para transformar esforço comercial em resultados previsíveis.</p>
  <p>O Grupo AM Consultoria torna estratégias, processos e ferramentas de gestão comercial acessíveis aos pequenos e médios negócios. Ajudamos o empresário a assumir o papel de líder e organizar uma operação que a equipe consegue conduzir.</p></div>
 </div></section>
 <section class="am-section am-surface" aria-labelledby="am-pain-title"><div class="am-wrap"><h2 id="am-pain-title">O que está impedindo sua empresa de crescer?</h2>
  <div class="am-pain-grid">${pain.map(([heading,detail])=>`<article><h3>${heading}</h3><p>${detail}</p></article>`).join('')}</div></div>
 </section>
 <section class="am-section" id="metodologia"><div class="am-wrap"><h2>Em 90 dias, estruture sua operação comercial.</h2><p class="am-section-intro">Acompanhe um piloto, ajuste a rotina e prepare o gestor para dar continuidade ao trabalho.</p>
  <ol class="am-journey">${cycles.map(([heading,delivery],i)=>`<li><p class="am-cycle">Dias ${(officialMilestones[i-1]??0)+1} a ${officialMilestones[i]}</p><h3>${heading}</h3><p>${delivery}</p><ul>${modules.slice(...cycleModules[i]).map(module=>`<li>${module}</li>`).join('')}</ul></li>`).join('')}</ol>
  <a class="button am-outline" href="/metodo">Conhecer a metodologia STAR 90</a>
 </div></section>
 <section class="am-section am-surface" id="consultoria"><div class="am-wrap"><h2>Estratégia que se transforma em execução.</h2>
  <div class="am-service-grid">${services.map(([heading,detail],i)=>`<article><span class="am-icon">${icon(i)}</span><h3>${heading}</h3><p>${detail}</p><a class="am-card-link" href="${whatsapp()}?text=${encodeURIComponent('Olá! Quero saber mais sobre '+heading+'.')}" aria-label="Conversar sobre ${heading}">Conversar sobre esta solução</a></article>`).join('')}</div>
 </div></section>
 <section class="am-section" id="sobre"><div class="am-wrap am-about">
  <figure><img src="${portrait}" width="820" height="865" loading="lazy" alt="Retrato de Anderson Magalhães"><figcaption>Anderson Magalhães</figcaption></figure>
  <div><h2>Gestão comercial é construir uma empresa preparada para crescer.</h2><p>Anderson Magalhães é administrador, tem MBA em Gestão Estratégica de Negócios e experiência em gestão comercial e relacionamento com clientes.</p><p>Seu trabalho é ajudar gestores de pequenas e médias empresas a organizar o funil, desenvolver a equipe e implantar uma rotina de acompanhamento que possam manter no dia a dia.</p>${contactButton()}</div>
 </div></section>
 <section class="am-section am-surface" id="diagnostico"><div class="am-wrap am-diagnostic">
  <div><h2>Descubra o que está limitando o crescimento da sua empresa.</h2><p>Conte como sua operação funciona hoje. A equipe da AM vai analisar seu principal desafio e entrar em contato para conversar sobre o próximo passo.</p>${notice?`<p class="am-notice" role="status">${esc(notice)}</p>`:''}</div>
  ${renderDiagnostic(csrf,leadId,values)}
 </div></section>
 <div class="am-section am-resources"><div class="am-wrap am-split">
  <section id="ferramentas"><h2>Ferramentas STAR 90</h2><p>Conheça o assistente e acesse o portal para acompanhar os materiais e as entregas do seu projeto.</p><div class="am-actions"><a class="button am-outline" href="/assistente">Abrir assistente</a><a class="am-card-link" href="/entrar">Entrar no portal</a></div></section>
  <section id="conteudos"><h2>Conteúdos sobre gestão comercial</h2><p>Veja os ciclos do STAR 90, as perguntas frequentes e como preparar uma primeira conversa com a consultoria.</p><a class="am-card-link" href="/metodo#jornada">Ver conteúdos do método</a></section>
 </div></div>
 </main>
 <footer class="am-footer"><div class="am-wrap am-footer-grid">
  <div class="am-footer-brand"><a class="am-brand" href="/#inicio" aria-label="Grupo AM Consultoria, voltar ao início">${logo}</a><p>Transformamos estratégia em execução e execução em crescimento.</p></div>
  <nav aria-labelledby="am-footer-institutional"><p class="am-footer-title" id="am-footer-institutional">Institucional</p>
   <a href="#sobre">Sobre a AM</a><a href="/metodo">Metodologia STAR 90</a><a href="/entrar">Área do cliente</a></nav>
  <nav aria-labelledby="am-footer-contact"><p class="am-footer-title" id="am-footer-contact">Contato e políticas</p>
   <a href="${whatsapp()}" target="_blank" rel="noopener noreferrer" aria-describedby="am-footer-external">WhatsApp</a>
   <a href="${instagram}" target="_blank" rel="noopener noreferrer" aria-describedby="am-footer-external">Instagram</a>
   <a href="/privacidade">Política de privacidade</a><a href="/termos">Termos de uso</a></nav>
  <span id="am-footer-external" hidden>Abre em nova aba</span>
 </div></footer>${salesChatWidget(csrf)}</body></html>`;
}

export function institutionalLegal(page){
 const body=page==='privacidade'?[
  ['Dados que recebemos','Ao enviar o diagnóstico, você informa nome, empresa, segmento, e-mail, WhatsApp, faixa de faturamento e o principal desafio comercial. A consulta ao site usa um cookie de sessão para manter os formulários e os recursos de acesso operando.'],
  ['Como usamos os dados','A equipe da AM usa essas informações para analisar seu pedido, responder pelo canal fornecido e acompanhar a solicitação. Quando a assistência por IA está habilitada, a descrição do desafio pode ser processada pela Groq. O chat informa separadamente quando perguntas gerais podem ser processadas pela OpenAI.'],
  ['Como exercer seus direitos','Para solicitar acesso, correção, exclusão ou esclarecer dúvidas sobre seus dados, contate a AM pelo WhatsApp abaixo. Informe apenas os dados necessários para identificar sua solicitação.']
 ]:[
  ['Uso do site','A página apresenta os serviços da AM Consultoria, o Método STAR 90 e os canais para solicitar atendimento. Use os formulários apenas com informações que você pode compartilhar.'],
  ['Solicitações e contratação','O envio de um diagnóstico é um pedido de contato. Escopo, condições, prazos e valores são tratados diretamente com a consultoria.'],
  ['Portal e materiais','Os materiais do STAR 90 destinam-se ao uso autorizado no projeto. A conta de acesso é pessoal. Para dúvidas sobre os materiais ou sobre o uso do site, fale com a AM.']
 ];
 return `<section><div class="wrap narrow"><h1>${page==='privacidade'?'Política de privacidade':'Termos de uso'}</h1>${body.map(([heading,detail])=>`<h2>${heading}</h2><p>${detail}</p>`).join('')}${contactButton('Falar com a AM Consultoria')}</div></section>`;
}
