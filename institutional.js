import {salesFunnel} from './sales-funnel.js';
import {starIntro,starIntroStyle} from './star-intro.js';
import {officialMilestones} from './method.js';
import {esc,form,intakeAiNotice,publicTransitionAssets,salesChatAssets,salesChatWidget} from './view.js';

const site='https://grupoamconsultoria.com.br';
const title='Grupo AM Consultoria | Gestão Comercial e Metodologia STAR 90';
const description='Estruture sua área comercial, conquiste novos clientes e desenvolva uma operação comercial preparada para crescer com o Grupo AM Consultoria e a metodologia STAR 90.';
const logo='<img src="/marca-01.webp" width="850" height="177" alt="Anderson Magalhães | Método STAR Comercial">';
const portrait='/anderson-magalhaes.webp';
const instagram='https://www.instagram.com/andersonmagalhaes.am/';
const whatsapp=()=> {
 const configured=process.env.SALES_CHAT_WHATSAPP?.trim();
 return 'https://wa.me/'+(/^\d{10,15}$/.test(configured||'')?configured:'5511951183459');
};
const nav=[
 ['#inicio','Início'],['#desafios','Sobre'],['#consultoria','Consultoria'],
 ['/metodo','Metodologia STAR 90'],['#diagnostico','Diagnóstico'],
 ['#ferramentas','Ferramentas'],['#conteudos','Conteúdos']
];
const milestones=[
 'Mapa do funil, meta e primeira revisão',
 'Propostas priorizadas e painel revisto',
 'Comparativo e plano de continuidade com o gestor'
];
const challenges=[
 ['Vendas imprevisíveis','A equipe vende, mas você tem dificuldade para prever o fechamento do mês e saber onde agir para alcançar a meta.'],
 ['Tudo passa pelo dono','Aprovações, negociações e decisões dependem de você, o que atrasa a operação e toma tempo da gestão.'],
 ['Equipe sem direção','Sem metas claras e uma rotina de acompanhamento, cada vendedor trabalha de um jeito e oportunidades ficam sem retorno.']
];
const menu=()=>nav.map(([url,label],i)=>`<a href="${url}"${i===0?' aria-current="page"':''}>${label}</a>`).join('');
const contactButton=(label='Falar pelo WhatsApp')=>`<a class="button" href="${whatsapp()}">${label}</a>`;

function renderDiagnostic(csrf,leadId,values,errors,notice,failure){
 const value=key=>esc(typeof values[key]==='string'?values[key]:'');
 const attributes=key=>`id="am-diagnostic-${key}" name="${key}" required aria-describedby="am-error-${key}"${errors[key]?' aria-invalid="true"':''}`;
 const error=key=>`<p class="am-field-error" id="am-error-${key}"${errors[key]?'':' hidden'}>${esc(errors[key]||'')}</p>`;
 const label=(key,text)=>`<label for="am-diagnostic-${key}">${text} <span aria-hidden="true">*</span></label>`;
 const field=(key,text,type,autocomplete,limits)=>`<div class="am-field">${label(key,text)}<input ${attributes(key)} type="${type}" autocomplete="${autocomplete}" ${limits} value="${value(key)}">${error(key)}</div>`;
 return `<div class="am-diagnostic-card" role="group" aria-labelledby="am-diagnostic-form-title">
 <h3 id="am-diagnostic-form-title">Solicite informações sobre o diagnóstico</h3>
 <p class="am-notice" data-diagnostic-success role="status" tabindex="-1"${notice?'':' hidden'}>${esc(notice)}</p>
 ${notice?'':form('/contato#diagnostico',`<input type="hidden" name="id" value="${esc(leadId)}"><input type="hidden" name="source" value="institucional">
  <div class="honey" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>
  <p class="am-form-note">* Campos obrigatórios</p>
  <div class="am-fields">
   ${field('name','Nome','text','name','maxlength="300"')}
   ${field('company','Empresa','text','organization','maxlength="300"')}
   ${field('segment','Segmento','text','off','minlength="2" maxlength="120"')}
   ${field('phone','WhatsApp com DDD','tel','tel','inputmode="tel" minlength="10" maxlength="30"')}
  </div>
  ${field('email','E-mail profissional','email','email','inputmode="email" maxlength="254"')}
  <div class="am-field">${label('challenge','Principal desafio comercial')}
   <textarea ${attributes('challenge')} rows="3" minlength="8" maxlength="2000" placeholder="Ex.: recebemos pedidos de orçamento, mas poucas propostas viram vendas.">${value('challenge')}</textarea>${error('challenge')}
  </div>
  <div class="am-diagnostic-privacy" id="am-privacy-note">
   <p>Usaremos seus dados para responder à solicitação. Evite incluir documentos ou dados sensíveis.</p>
   ${intakeAiNotice()}
   <div>
    <label class="am-consent"><input ${attributes('privacy')} type="checkbox" value="on"${values.privacy==='on'?' checked':''}><span>Li a <a href="/privacidade">Política de privacidade</a>. <span aria-hidden="true">*</span></span></label>
    ${error('privacy')}
   </div>
  </div>
  <p class="am-field-error" data-diagnostic-error role="alert"${failure?'':' hidden'}>${esc(failure)}</p>
  <button class="button" type="submit">Solicitar valor e horários</button>
  <span class="am-diagnostic-announcement" data-diagnostic-progress role="status"></span>`,csrf,'am-form')}
 </div>`;
}

export function institutionalPage(csrf,leadId,{notice='',values={},errors={},failure='',showIntro=true}={}){
 const schema={'@context':'https://schema.org','@type':'ProfessionalService',name:'Grupo AM Consultoria',url:site+'/',logo:site+'/marca-01.webp',image:site+portrait,founder:{'@type':'Person',name:'Anderson Magalhães'},sameAs:[instagram]};
 return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>${title}</title><meta name="description" content="${description}"><link rel="canonical" href="${site}/">
 <meta property="og:type" content="website"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:url" content="${site}/"><meta property="og:image" content="${site}${portrait}"><meta property="og:locale" content="pt_BR">
 <script type="application/ld+json">${JSON.stringify(schema)}</script><link rel="icon" type="image/png" href="/am-favicon.png">
 <link rel="stylesheet" href="/style.css?v=4"><link rel="stylesheet" href="/action-buttons.css?v=5"><link rel="stylesheet" href="/star90-theme.css?v=1"><link rel="stylesheet" href="/entry.css?v=19">
 <script src="/institutional.js?v=4" defer></script>${publicTransitionAssets}${showIntro?starIntroStyle:''}${salesChatAssets}</head>
 <body class="am-home">${showIntro?starIntro():''}<a class="skip" href="#inicio">Ir ao conteúdo</a>
 <header class="am-header"><div class="am-wrap am-nav-shell"><a class="am-brand" href="/" aria-label="Grupo AM Consultoria, início">${logo}</a>
   <nav class="am-nav" aria-label="Principal">${menu()}</nav>
   <div class="am-nav-contact">${contactButton()}</div>
   <details class="am-mobile-menu"><summary>Menu</summary><nav aria-label="Principal no celular">${menu()}<a href="/entrar">Área do cliente</a>${contactButton()}</nav></details>
 </div></header>
 <main id="inicio" tabindex="-1">
 <section class="am-hero" aria-labelledby="am-title"><div class="am-ambient" aria-hidden="true"></div>
  <div class="am-wrap am-hero-grid">
   <div class="am-copy">
    <p class="eyebrow am-hero-eyebrow">AM Consultoria · Implantação comercial B2B</p>
    <h1 id="am-title">Organize as vendas da sua empresa <em>em 90 dias</em></h1>
    <p>Com o STAR 90, a AM Consultoria ajuda sua equipe a mapear o funil, definir próximos passos para as propostas e acompanhar a evolução do Dia 1 ao Dia 90.</p>
    <div class="am-actions"><a class="button" href="#diagnostico">Consultar valor e horários do diagnóstico</a><a class="button am-outline" href="/metodo">Conhecer o STAR 90</a></div>
   </div>
   <figure class="am-portrait"><img src="${portrait}" width="820" height="865" fetchpriority="high" alt="Anderson Magalhães, consultor comercial">
    <figcaption><strong>Anderson Magalhães</strong><span>Especialista em gestão comercial</span></figcaption>
   </figure>
   <button class="am-motion" type="button" hidden>Pausar movimento</button>
  </div>
 </section>
 <section class="am-section am-milestones" id="metodologia" data-suppress-chat><div class="am-wrap">
  <h2>O que sua equipe recebe em 90 dias</h2>
  <ol class="am-journey">${milestones.map((delivery,i)=>`<li><p class="am-cycle">Dia ${officialMilestones[i]}</p><h3>${delivery}</h3></li>`).join('')}</ol>
  <a class="button am-outline" href="/metodo#jornada">Ver a jornada completa do STAR 90</a>
 </div></section>
 <section class="am-section am-position" id="desafios" data-suppress-chat aria-labelledby="am-position-title">
  <div class="am-wrap am-split am-position-grid">
   <div class="am-position-copy">
    <h2 id="am-position-title">Sua empresa pode crescer sem depender só de você.</h2>
    <p>A AM Consultoria estrutura processos, metas e rotinas para sua equipe vender com mais autonomia.</p>
   </div>
   <div class="am-challenges">
    <h3>O que trava suas vendas?</h3>
    <div class="am-challenges-list">${challenges.map(([heading,detail])=>`
     <details name="am-sales-challenges">
      <summary><span>${heading}</span><span class="am-challenge-icon" aria-hidden="true"></span></summary>
      <p>${detail}</p>
     </details>`).join('')}</div>
   </div>
  </div>
 </section>
 ${salesFunnel(whatsapp())}
 <section class="am-section am-surface" id="diagnostico" tabindex="-1" aria-labelledby="am-diagnostic-title" data-suppress-chat><div class="am-wrap am-diagnostic">
  <div class="am-diagnostic-copy">
   <p class="eyebrow">Diagnóstico comercial</p>
   <h2 id="am-diagnostic-title">Descubra o que está travando suas vendas</h2>
   <p class="am-diagnostic-description">Identifique onde sua empresa perde oportunidades e defina o que precisa mudar primeiro no seu processo comercial.</p>
   <p class="am-diagnostic-next"><strong>O Diagnóstico Comercial é um serviço pago.</strong> Envie seu desafio para receber o valor e os horários disponíveis.</p>
  </div>
  ${renderDiagnostic(csrf,leadId,values,errors,notice,failure)}
  <div class="am-diagnostic-steps">
   <h3>Como funciona</h3>
   <ol>
    <li>Conte o principal desafio comercial da sua empresa.</li>
    <li>Nossa equipe retorna com o valor e os horários disponíveis.</li>
    <li>Se fizer sentido para você, combinamos o agendamento.</li>
   </ol>
  </div>
 </div></section>
 <div class="am-section am-resources"><div class="am-wrap am-split">
  <section id="ferramentas"><h2>Ferramentas STAR 90</h2><p>Conheça o assistente e acesse o portal para acompanhar os materiais e as entregas do seu projeto.</p><div class="am-actions"><a class="button am-outline" href="/assistente">Abrir assistente</a><a class="am-card-link" href="/entrar">Entrar no portal</a></div></section>
  <section id="conteudos"><h2>Conteúdos sobre gestão comercial</h2><p>Veja os ciclos do STAR 90, as perguntas frequentes e como preparar uma primeira conversa com a consultoria.</p><a class="am-card-link" href="/metodo#jornada">Ver conteúdos do método</a></section>
 </div></div>
 </main>
 <footer class="am-footer"><div class="am-wrap am-footer-grid">
  <div class="am-footer-brand"><a class="am-brand" href="/#inicio" aria-label="Grupo AM Consultoria, voltar ao início">${logo}</a><p>Transformamos estratégia em execução e execução em crescimento.</p></div>
  <nav aria-labelledby="am-footer-institutional"><p class="am-footer-title" id="am-footer-institutional">Institucional</p>
   <a href="#desafios">Sobre a AM</a><a href="/metodo">Metodologia STAR 90</a><a href="/entrar">Área do cliente</a></nav>
  <nav aria-labelledby="am-footer-contact"><p class="am-footer-title" id="am-footer-contact">Contato e políticas</p>
   <a href="${whatsapp()}" target="_blank" rel="noopener noreferrer" aria-describedby="am-footer-external">WhatsApp</a>
   <a href="${instagram}" target="_blank" rel="noopener noreferrer" aria-describedby="am-footer-external">Instagram</a>
   <a href="/privacidade">Política de privacidade</a><a href="/termos">Termos de uso</a></nav>
  <span id="am-footer-external" hidden>Abre em nova aba</span>
 </div></footer>${salesChatWidget(csrf)}</body></html>`;
}

export function institutionalLegal(page){
 const body=page==='privacidade'?[
  ['Dados que recebemos','Ao consultar o diagnóstico comercial, você informa nome, empresa, segmento, e-mail, WhatsApp e o principal desafio comercial. A consulta ao site usa um cookie de sessão para manter os formulários e os recursos de acesso operando.'],
  ['Como usamos os dados','A equipe da AM usa essas informações para analisar seu pedido, responder pelo canal fornecido e acompanhar a solicitação. Quando a assistência por IA está habilitada, a descrição do desafio pode ser processada pela Groq. O chat informa separadamente quando perguntas gerais podem ser processadas pela OpenAI.'],
  ['Diagnóstico e onboarding do cliente','As respostas do diagnóstico, a opção “Não sei” e os responsáveis, prazos e status do onboarding ficam armazenados no banco do portal e vinculados à empresa. A equipe autorizada da AM pode consultá-los para preparar e acompanhar a implantação. Essas respostas não são enviadas a ferramentas de IA ou analytics e não são incluídas nos logs da aplicação.'],
  ['Como exercer seus direitos','Para solicitar acesso, correção, exclusão ou esclarecer dúvidas sobre seus dados, contate a AM pelo WhatsApp abaixo. Informe apenas os dados necessários para identificar sua solicitação.']
 ]:[
  ['Uso do site','A página apresenta os serviços da AM Consultoria, o Método STAR 90 e os canais para solicitar atendimento. Use os formulários apenas com informações que você pode compartilhar.'],
  ['Solicitações e contratação','O diagnóstico comercial é um serviço pago. Ao enviar o formulário, você solicita informações sobre valor e agendamento. A contratação é acertada diretamente com a consultoria.'],
  ['Portal e materiais','Os materiais do STAR 90 destinam-se ao uso autorizado no projeto. A conta de acesso é pessoal. Para dúvidas sobre os materiais ou sobre o uso do site, fale com a AM.']
 ];
 return `<section><div class="wrap narrow"><h1>${page==='privacidade'?'Política de privacidade':'Termos de uso'}</h1>${body.map(([heading,detail])=>`<h2>${heading}</h2><p>${detail}</p>`).join('')}${contactButton('Falar com a AM Consultoria')}</div></section>`;
}
