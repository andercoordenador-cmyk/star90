import {cycles,modules,localDate} from './method.js';
export const esc=(value='')=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const input=(name,label,value='',type='text',required=true)=>`<label>${esc(label)}<input name="${esc(name)}" type="${type}" value="${esc(value)}" maxlength="300" ${required?'required':''}></label>`;
export const area=(name,label,value='',required=true)=>`<label>${esc(label)}<textarea name="${esc(name)}" maxlength="2000" rows="3" ${required?'required':''}>${esc(value)}</textarea></label>`;
export const button=label=>`<button class="button">${esc(label)}</button>`;
export function form(action,body,token,cls=''){
 return `<form class="${cls}" method="post" action="${esc(action)}"><input type="hidden" name="_csrf" value="${esc(token)}">${body}</form>`;
}
const brand='<a href="/" class="brand"><img src="/marca-01.webp" width="850" height="177" alt="Anderson Magalhães | Método STAR Comercial"></a>';
const adminIcons={
 home:'<path d="M3 10 12 3l9 7v10h-6v-6H9v6H3z"/>',
 building:'<path d="M5 21V4h11v17M16 10h3v11M3 21h18M9 8h3m-3 4h3m-3 4h3"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
 wallet:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
 document:'<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/>'
};
const topIcons={
 sidebar:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
 inbox:'<path d="M17 8a5 5 0 0 0-10 0c0 5-2 6-2 8h14c0-2-2-3-2-8m-7 11a2 2 0 0 0 4 0"/>',
 chevron:'<path d="m6 9 6 6 6-6"/>'
};
const topIcon=name=>`<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${topIcons[name]}</svg>`;
const themePicker='<label class="portal-theme" hidden>Tema<select id="portal-theme"><option value="light">☀ Claro</option><option value="dark" selected>☾ Escuro</option></select></label>';
export const isConsultant=email=>email.toLowerCase()==='ander.coordenador@gmail.com';
function portalHeader(isAdmin,user,csrf,crmDashboard){
 const logout=form('/sair','<button class="link">Sair</button>',csrf);
 if(!isAdmin)return `<header class="admin-top">${themePicker}${logout}</header>`;
 const isAnderson=isConsultant(user.email);
 const name=isAnderson?'Anderson Magalhães':user.email.split('@')[0];
 const initials=isAnderson?'AM':Array.from(name).slice(0,2).join('').toLocaleUpperCase('pt-BR');
 return `<header class="admin-top admin-toolbar">
  <button type="button" class="admin-toolbar-control" data-admin-sidebar-toggle aria-label="Alternar menu lateral" aria-controls="admin-sidebar" aria-expanded="true">${topIcon('sidebar')}</button>
  ${crmDashboard?'<h1 class="crm-top-title">Dashboard comercial</h1>':''}
  ${crmDashboard?`<form class="crm-top-search" action="/admin/crm" role="search">
   <input type="hidden" name="workspace" value="${esc(crmDashboard.id)}"><input type="hidden" name="pipeline" value="${esc(crmDashboard.pipeline)}"${crmDashboard.pipeline?'':' disabled'}>
   <input type="search" name="busca" maxlength="120" aria-label="Buscar leads ou empresas" placeholder="Buscar leads ou empresas" value="${esc(crmDashboard.search)}">
   <button class="button">Buscar</button></form>`:''}
  <div class="admin-toolbar-actions">
   ${user.crmScoped?'':`<a class="admin-toolbar-control" href="/admin/solicitacoes" aria-label="Solicitações">${topIcon('inbox')}</a>`}
   <details class="admin-account-menu">
    <summary${crmDashboard?` aria-label="Conta de ${esc(name)}"`:''}><span class="admin-account-avatar" aria-hidden="true">${esc(initials)}</span>
     <span class="admin-account-name"><strong>${esc(name)}</strong><small>${esc(crmDashboard?.role||(isAnderson?'Consultor':'Administração'))}</small></span>${topIcon('chevron')}</summary>
    <div class="admin-account-panel"><p>${esc(user.email)}</p>${themePicker}${logout}</div>
   </details>
  </div></header>`;
}
export const clientSections=[
 ['','Início','home'],['/diagnostico','Diagnóstico','document'],['/reunioes','Reuniões','calendar'],
 ['/financeiro','Financeiro','wallet'],['/materiais','Materiais','document'],['/documentos','Documentos','document'],
 ['/suporte','Suporte','document']
];
function salesChatWidget(csrf){
 return `<div class="sales-chat" data-sales-chat data-csrf="${esc(csrf)}" hidden>
  <button class="button" type="button" data-chat-open aria-expanded="false" aria-controls="sales-chat-panel">Conversar com a AM</button>
  <section id="sales-chat-panel" class="sales-chat-panel" aria-labelledby="sales-chat-title" hidden>
   <div class="sales-chat-header"><h2 id="sales-chat-title">Chat comercial</h2><button type="button" data-chat-close aria-label="Fechar chat">×</button></div>
   <div class="sales-chat-log" role="log" aria-label="Conversa" tabindex="0">
    <p>Olá! Sou o assistente comercial da AM Consultoria. Como posso ajudar sua empresa a organizar as vendas?</p>
    <p>Perguntas gerais podem ser processadas pela OpenAI. Para deixar seu contato, escolha uma opção abaixo. Evite enviar documentos ou dados sensíveis.</p>
   </div>
   <div class="sales-chat-actions">
    <button type="button" data-chat-handoff>Falar com uma pessoa</button>
    <button type="button" data-chat-qualify>Quero um diagnóstico</button>
   </div>
   <div class="sales-chat-consent" data-chat-consent hidden>
    <p>Se você autorizar, a AM Consultoria guardará seus dados nesta solicitação para avaliar seu interesse e entrar em contato. Os dados de contato são coletados em etapas e ficam na fila interna da equipe. Perguntas gerais podem ser processadas pela OpenAI.</p>
    <button type="button" data-chat-accept>Autorizo o contato</button>
    <button type="button" data-chat-cancel>Agora não</button>
   </div>
   <div class="sales-chat-status" role="status" data-chat-status></div>
   <div class="sales-chat-compose"><label for="sales-chat-message">Sua mensagem</label>
    <div><input id="sales-chat-message" maxlength="600" autocomplete="off"><button class="button" type="button" data-chat-send>Enviar</button></div>
   </div>
  </section>
 </div>`;
}
const salesChatAssets='<link rel="stylesheet" href="/sales-chat.css"><script src="/sales-chat.js" defer></script>';

export function layout(title,body,{user,csrf,publicPage=false,notice,adminPath,preview,themeScope,crmDashboard}={}){
 const isAdmin=(!preview||preview.admin)&&user&&!user.project&&/^\/admin(?:\/|$)/.test(adminPath||'');
 const clientRoot=preview?.root||'/cliente';
 const isClient=preview&&!preview.admin||user?.project&&/^\/cliente(?:\/|$)/.test(adminPath||'');
 if(isAdmin||isClient){
  const adminGroups=[
   ['Início',[['/admin','Início','home'],['/admin/crm','CRM','building'],['/admin/agenda','Agenda','calendar']]],
   ['Operacional',[['/admin/financeiro','Financeiro','wallet'],['/admin/solicitacoes','Solicitações','document'],['/admin/agente-comercial','Agente comercial','document'],['/admin/prospeccao','Prospecção','document']]]
  ];
  const section=adminPath.slice(clientRoot.length).split('/')[1];
  const active=isAdmin?(preview?.admin?'':adminPath.startsWith('/admin/projetos/')?
   (adminPath.includes('/financeiro')?'/admin/financeiro':'/admin/empresas'):(adminPath.startsWith('/admin/crm/')?'/admin/crm':adminPath.replace(/\/$/,''))):
   (section?clientRoot+'/'+(section==='videochamada'?'reunioes':section):clientRoot);
  const navLinks=(entries,current)=>entries.map(([path,label,icon])=>{
   const graphic=icon?`<svg class="admin-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${adminIcons[icon]}</svg>`:'';
   return `<a href="${esc(path)}"${current===path?' aria-current="page"':''}>${graphic}${label}</a>`;
  }).join('');
  const portfolio=[
   ['/admin/empresas','Empresas','building'],
   ['/admin/entregas','Entregas mensais','calendar'],
   ['/admin/decisores','Sócios e decisores','document'],
   ['/admin/aniversariantes','Aniversariantes','calendar']
  ];
  const portfolioOpen=portfolio.some(([path])=>path===active)||adminPath.startsWith('/admin/projetos/');
  const crmLinks=crmDashboard?[
   ['/admin/crm','Dashboard','home'],
   ['#crm-funil','Leads','document'],
   ['/admin/crm/kanban?workspace='+encodeURIComponent(crmDashboard.id),'Funil comercial','building'],
   ['/admin/crm/sdr?workspace='+encodeURIComponent(crmDashboard.id),'Caixa de entrada','document'],
   ['#crm-empresas','Clientes','building'],
   ...(crmDashboard.agenda?[['/admin/agenda','Agenda','calendar']]:[]),
   ['#crm-tarefas','Tarefas','document'],['#crm-followups','Follow-ups','calendar'],
   ['#crm-inteligencia','Gerente IA','document'],
   ['#crm-integracoes','Integrações','document'],
   ...(!user.crmScoped?[['/admin','Painel STAR 90','home'],['/admin/financeiro','Financeiro','wallet']]:[])
  ]:null;
  const nav=crmLinks?navLinks(crmLinks,'/admin/crm'):isAdmin&&user.crmScoped?navLinks([['/admin/crm','CRM','building'],['/admin/crm/sdr','Caixa de entrada','document']],active):isAdmin?adminGroups.map(([label,entries])=>
   `<div class="admin-nav-group"><p>${label}</p>${navLinks(entries,active)}</div>`
  ).join('')+`<details class="admin-portfolio"${portfolioOpen?' open':''}><summary>Carteira</summary>
   <div class="admin-portfolio-links">${navLinks(portfolio,active)}</div></details>`:navLinks(clientSections.map(([path,label])=>[clientRoot+path,label]),active);
  const adminClientRoot=preview?.admin?preview.root:'/admin/area-cliente';
  const clientMenu=isAdmin&&!user.crmScoped&&!crmDashboard?`<div class="admin-client-menu"><h2>Área do Cliente</h2><nav aria-label="Área do Cliente">${navLinks(
   clientSections.map(([path,label,icon])=>[adminClientRoot+path,label,icon]),
   preview?.admin?clientRoot+(section?'/'+section:''):adminPath.replace(/\/$/,'')
  )}</nav></div>`:'';
  return `<!doctype html><html lang="pt-BR" data-theme-area="${isAdmin?'admin':'cliente'}"${themeScope?` data-theme-scope="${esc(themeScope)}"`:''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)} | Anderson Magalhães</title><script src="/portal-theme.js?v=3"></script><link rel="stylesheet" href="/style.css?v=3"><link rel="stylesheet" href="/admin.css?v=53"><link rel="stylesheet" href="/action-buttons.css?v=5"><link rel="stylesheet" href="/star90-theme.css?v=1"><script src="/app.js?v=4" defer></script>${crmDashboard?'<link rel="stylesheet" href="/crm-dashboard.css?v=4">':''}</head><body class="admin-shell${isClient?' client-shell':''}"><a class="skip" href="#conteudo">Ir ao conteúdo</a><aside class="admin-sidebar" id="admin-sidebar"><a class="brand" aria-label="${isAdmin?'STAR 90 · Início':'Área do cliente · Início'}" href="${isAdmin?(user.crmScoped?'/admin/crm':'/admin'):esc(clientRoot)}"><img src="/marca-01.webp" width="850" height="177" alt="Anderson Magalhães | Método Star Comercial"></a><nav aria-label="${isAdmin?'Administração':'Área do cliente'}">${nav}</nav>${clientMenu}</aside><div class="admin-workspace">${portalHeader(isAdmin,user,csrf,crmDashboard)}<main id="conteudo">${preview?`<div class="wrap notice client-preview"><div><strong>${preview.admin?'Empresa: '+esc(preview.name):'Área do cliente'}</strong> · Modo de consulta</div><div class="client-actions">${preview.admin?`<a href="${esc(preview.switchUrl)}">Trocar empresa</a>`:''}<a href="${esc(preview.back)}">← Voltar à ficha da empresa</a></div></div>`:''}${notice?`<div class="wrap notice" role="status">${esc(notice)}</div>`:''}${body}</main></div></body></html>`;
 }
 const desc='Implante uma rotina de acompanhamento de propostas B2B e compare a evolução do Dia 1 ao Dia 90.';
 return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)} | STAR 90</title><meta name="description" content="${desc}"><meta property="og:title" content="${esc(title)} | STAR 90"><meta property="og:description" content="${desc}">${publicPage?'':'<meta name="robots" content="noindex,nofollow">'}<link rel="stylesheet" href="/style.css?v=3"><link rel="stylesheet" href="/action-buttons.css?v=5"><link rel="stylesheet" href="/star90-theme.css?v=1"><script src="/app.js?v=2" defer></script>${publicPage?salesChatAssets:''}</head><body><a class="skip" href="#conteudo">Ir ao conteúdo</a><header><div class="wrap nav">${brand}<nav aria-label="Principal">${user?`<a href="${user.project?'/cliente':user.crmScoped?'/admin/crm':'/admin'}">Início</a>${user.project?'<a href="/cliente/financeiro">Financeiro</a>':''}${form('/sair','<button class="link">Sair</button>',csrf)}`:'<a href="/entrar">Área do cliente</a><a class="button top-cta" href="/metodo#diagnostico">Solicitar diagnóstico comercial</a>'}</nav></div></header><main id="conteudo">${notice?`<div class="wrap notice" role="status">${esc(notice)}</div>`:''}${body}</main><footer><div class="wrap footer">${brand}<a href="/assistente">Assistente STAR 90</a><a href="/entrar">Área do cliente</a></div></footer>${publicPage?salesChatWidget(csrf):''}</body></html>`;
}
export function entryView(csrf=''){
 return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
 <meta name="viewport" content="width=device-width, initial-scale=1">
 <title>STAR 90 CRM | Atendimento e vendas para pequenas empresas</title>
 <meta name="description" content="Organize leads, acompanhe seu funil e reúna conversas de WhatsApp e Instagram no CRM STAR 90.">
 <link rel="stylesheet" href="/style.css?v=3"><link rel="stylesheet" href="/entry.css?v=8"><link rel="stylesheet" href="/action-buttons.css?v=5"><link rel="stylesheet" href="/star90-theme.css?v=1">${salesChatAssets}</head>
 <body class="entry-page"><a class="skip" href="#conteudo">Ir ao conteúdo</a>
 <header><div class="wrap"><div class="brand"><img src="/marca-01.webp" width="850" height="177" alt="Anderson Magalhães | Método STAR Comercial"></div></div></header>
 <main class="wrap entry-content" id="conteudo">
  <section class="entry-hero" aria-labelledby="entry-crm">
   <div class="entry-intro"><h1 id="entry-crm">Saiba quem precisa de <em>retorno hoje</em></h1>
    <p>O CRM STAR 90 ajuda pequenas equipes comerciais a organizar leads no Kanban, reunir conversas de WhatsApp e Instagram e usar um SDR com IA para apoiar o primeiro atendimento.</p>
    <div class="entry-actions"><a class="button" href="/demonstracao-crm">Solicitar demonstração do CRM</a>
     <a class="entry-login" href="/entrar">Entrar no CRM</a></div></div>
   <figure class="entry-preview"><img src="/crm-kanban-demonstracao.webp" width="705" height="376" alt="Kanban da STAR 90 com leads fictícios em etapas de venda"><figcaption>Kanban da STAR 90 com dados fictícios</figcaption></figure>
  </section>
  <div class="entry-options">
  <article class="entry-card" aria-labelledby="entry-method"><h2 id="entry-method">Consultoria comercial</h2>
  <p>Conheça a consultoria e descubra seus dois estilos DISC predominantes ao contratar.</p><a class="button" href="/metodo">Conhecer o método</a></article>
  <article class="entry-card" aria-labelledby="entry-client"><h2 id="entry-client">Área do Cliente</h2>
  <p>Já recebeu seu convite? Entre para acompanhar seu projeto.</p><a class="button entry-secondary" href="/entrar">Entrar no portal</a></article>
  </div>
 </main>${salesChatWidget(csrf)}</body></html>`;
}
const intakeAiNotice=()=>process.env.GROQ_PUBLIC_API_KEY?.trim()
 ? '<p>A Groq pode processar a descrição do desafio para ajudar a equipe a preparar a resposta. Evite incluir dados pessoais ou confidenciais na descrição.</p>'
 : '';
export function crmDemo(csrf,leadId){
 return `<section><div class="wrap contact"><div><h1>Veja seu funil na STAR 90</h1>
  <p>Solicite uma demonstração do Kanban, da caixa de entrada e do SDR com IA para sua equipe.</p></div>
  ${form('/contato',`<input type="hidden" name="id" value="${leadId}"><input type="hidden" name="interesse" value="crm">
   <div class="honey" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>
   ${input('name','Nome')}${input('company','Empresa')}${input('email','E-mail profissional','','email')}
   ${input('phone','Telefone (opcional)','','tel',false)}${area('challenge','O que você quer organizar no atendimento ou nas vendas?')}
   ${intakeAiNotice()}${button('Solicitar demonstração')}`,csrf,'panel')}</div></section>`;
}
export function loginView(csrf,notice){
 const fields=`<label for="login-email">E-mail</label><input id="login-email" name="email" type="email" autocomplete="username" maxlength="254" placeholder="voce@empresa.com.br" required>
   <label for="login-password">Senha</label><div class="login-password"><input id="login-password" name="password" type="password" autocomplete="current-password" maxlength="128" required><button type="button" data-password-toggle aria-controls="login-password" hidden>Mostrar</button></div>
   ${button('Entrar')}<a class="login-recovery" href="/recuperar">Recuperar senha</a>`;
 return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Entrar no STAR 90</title><link rel="stylesheet" href="/style.css?v=3"><link rel="stylesheet" href="/login.css"><link rel="stylesheet" href="/action-buttons.css?v=5"><link rel="stylesheet" href="/star90-theme.css?v=1"><script src="/login.js" defer></script></head>
 <body class="login-page"><a class="skip" href="#conteudo">Ir ao conteúdo</a><header><div class="wrap nav">${brand}<nav aria-label="Principal"><a href="/metodo">Conheça o Método STAR</a></nav></div></header><main id="conteudo">
  ${notice?`<div class="wrap notice" role="status">${esc(notice)}</div>`:''}
  <section class="login-scene" aria-labelledby="login-title"><div class="login-ambient" aria-hidden="true"></div><div class="login-arc" aria-hidden="true"></div><div class="login-specks" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
  <div class="wrap login-composition">
   <div class="login-intro"><p class="eyebrow">PORTAL DO CLIENTE</p><h1 id="login-title">Sua evolução comercial <em>em um só lugar.</em></h1><p>Acompanhe seu diagnóstico, suas reuniões e os resultados do STAR 90.</p></div>
   <div class="login-card"><h2>Acesse seu portal</h2>${form('/entrar',fields,csrf,'login-form')}</div>
   <ul class="login-steps" aria-label="Etapas do STAR 90"><li><i class="step-search" aria-hidden="true"></i>Diagnóstico</li><li><i class="step-plan" aria-hidden="true"></i>Implantação</li><li><i class="step-chart" aria-hidden="true"></i>Resultados</li></ul>
   <button type="button" class="login-motion" data-motion-toggle aria-pressed="false" hidden>Pausar movimento</button>
  </div></section></main></body></html>`;
}
export const demoPanel=(i)=>`<div class="demo-focus"><span>FOCO DO CICLO</span><strong>${cycles[i][0]}</strong></div><div class="demo-delivery"><span>ENTREGA DO MARCO</span><p>${cycles[i][1]}</p></div><div class="demo-action"><span>EXEMPLO DE PRÓXIMA AÇÃO</span><p>${cycles[i][2]}</p></div>`;
export function landing(csrf,leadId){
 const phases=['Situação','Tarefa','Ação','Resultado'];
 const questions=['Onde a negociação trava e como sabemos disso?','Qual gargalo a equipe consegue atacar primeiro?','Quem assume a próxima ação e qual é o prazo?','O que mudou e quem assume a continuidade?'];
 return `<section class="hero"><div class="wrap hero-grid"><div><p class="eyebrow">IMPLANTAÇÃO COMERCIAL B2B · 90 DIAS</p><h1>Dê um próximo passo a cada <em>proposta em aberto.</em></h1><p class="intro">O STAR 90 ajuda sua equipe a encontrar onde as negociações travam, implantar uma rotina semanal de acompanhamento e comparar a evolução do Dia 1 ao Dia 90.</p><div class="hero-links"><a class="button" href="#diagnostico">Solicitar diagnóstico comercial</a><a href="#jornada">Conhecer os 90 dias</a></div></div><section class="demo" aria-labelledby="demo-title"><div class="demo-head"><h2 id="demo-title">Jornada STAR 90</h2><span class="badge">Dados fictícios</span></div><div class="demo-tabs" role="group" aria-label="Marcos da demonstração">${cycles.map((_,i)=>`<button type="button" aria-pressed="${i===0}" aria-controls="demo-content" data-demo="${i}">Dia ${30*(i+1)}</button>`).join('')}</div><div id="demo-content" aria-live="polite">${demoPanel(0)}</div>${cycles.map((_,i)=>`<template id="demo-${i}">${demoPanel(i)}</template>` ).join('')}</section></div></section>
 <section class="light"><div class="wrap"><p class="eyebrow">O PONTO DE PARTIDA</p><h2>Onde as propostas perdem ritmo?</h2><div class="grid three">${[['Propostas ficam sem próximo passo','A equipe registra “aguardando retorno” e fica sem saber qual ação tomar.'],['O funil tem etapas vagas','Cada vendedor usa um critério diferente para avançar uma negociação.'],['A revisão termina sem decisão','As propostas são discutidas, mas a ação, o responsável e o prazo ficam em aberto.']].map(([t,d])=>`<article class="tile"><h3>${t}</h3><p>${d}</p></article>`).join('')}</div></div></section>
 <section><div class="wrap"><p class="eyebrow">MÉTODO STAR COMERCIAL</p><h2>Da proposta parada à próxima decisão</h2><div class="grid four">${phases.map((p,i)=>`<article class="tile"><strong class="letter">${p[0]}</strong><h3>${p}</h3><p>${questions[i]}</p></article>`).join('')}</div><p class="example"><strong>Exemplo ilustrativo da apostila.</strong> Uma proposta de manutenção industrial está aberta há 17 dias. O comprador informou que o gerente de operações precisa validar o escopo. A equipe pode combinar uma conversa com esse gerente para esclarecer o que falta.</p></div></section>
 <section class="light" id="jornada"><div class="wrap"><p class="eyebrow">JORNADA DE IMPLANTAÇÃO</p><h2>O trabalho em três ciclos</h2><div class="grid three">${cycles.map(([title,delivery],i)=>`<article class="tile"><p class="eyebrow">DIAS ${[1,31,61][i]} A ${30*(i+1)}</p><h3>${title}</h3><p>${delivery}</p><ul>${modules.slice([0,3,5][i],[3,5,7][i]).map(m=>`<li>${m}</li>`).join('')}</ul></article>`).join('')}</div><h3 class="subhead">O que sua equipe leva para a rotina</h3><ul class="deliverables"><li>Diagnóstico e linha de base</li><li>Plano de ação STAR</li><li>Rotina semanal de revisão</li><li>Painel de indicadores</li><li>Comparativo final</li><li>Plano de continuidade</li></ul></div></section>
 <section><div class="wrap about"><div><p class="eyebrow">QUEM CONDUZ O PROGRAMA</p><h2>Anderson Magalhães</h2></div><p>Administrador com MBA em Gestão Estratégica de Negócios e experiência em gestão comercial e relacionamento com clientes. Seu trabalho inclui mapear o funil, identificar gargalos e ajudar gestores a estruturar uma rotina que a equipe consiga manter.</p></div></section>
 <section class="light"><div class="wrap"><h2>Perguntas frequentes</h2>${[
 ['O que acontece quando solicito um diagnóstico?','A consultoria recebe seu contato para conhecer o desafio. Com um convite, você cria a senha e preenche o diagnóstico completo na área do cliente.'],
 ['Como funciona a implantação STAR 90?','O diagnóstico orienta a escolha da prioridade. A implantação acompanhada organiza a revisão semanal, os indicadores e a continuidade com o gestor. O escopo é apresentado em conversa comercial.'],
 ['Preciso trocar de CRM?','A primeira versão trabalha com dados informados a partir do CRM ou da planilha que a equipe já usa.'],
 ['Quando os 90 dias começam?','A contagem usa a data oficial definida pela consultoria. Você pode aceitar o convite e responder ao diagnóstico antes do início.']
 ].map(([q,a])=>`<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div></section>
 <section id="diagnostico"><div class="wrap contact"><div><p class="eyebrow">CONVERSA INICIAL</p><h2>Solicitar diagnóstico comercial</h2><p>Conte o principal desafio da sua equipe. A consultoria usará os dados para entrar em contato sobre sua solicitação.</p></div>${form('/contato',`<input type="hidden" name="id" value="${leadId}"><div class="honey" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>${input('name','Nome')}${input('company','Empresa')}${input('email','E-mail profissional','','email')}${input('phone','Telefone (opcional)','','tel',false)}${area('challenge','Principal desafio comercial')}${intakeAiNotice()}${button('Enviar solicitação')}`,csrf,'panel')}</div></section>`;
}
export const currency=value=>Number(value/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export const statusNames={draft:'Rascunho',sending:'Aguardando conciliação',pending:'Em aberto',overdue:'Vencida',paid:'Paga',cancelled:'Cancelada',refunded:'Estornada'};
export const billInfo=b=>`<strong>${esc(b.data.service)}</strong> · ${currency(b.data.cents)} · ${localDate(b.data.due)} · ${esc(statusNames[b.status])}${b.data.installment?' · Parcela '+esc(b.data.installment):''}`;

export const companyStatus=paused=>`<span class="admin-badge company-status${paused?'':' company-active'}">${paused?'Inativa':'Ativa'}</span>`;
export function companyActivity(value){
 if(!value)return 'Sem atividade registrada';
 return esc(new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'})
  .format(new Date(value.slice(0,10)+'T12:00:00Z')).replaceAll(' de ',' '));
}

export function companyPage(req,active,body,action=''){
 const {profile,subtitle}=req.companyHeader();
 const metrics=[
  ['Faturamento',profile.revenue,'Valor inicial informado'],
  ['Pessoas',profile.people,'Porte da operação'],
  ['NPS médio',profile.nps?Number(profile.nps).toLocaleString('pt-BR'):'','Nota informada'],
  ['Vencimento',profile.renewal?localDate(profile.renewal):'','Próxima renovação']
 ];
 const {name,paused}=req.project;
 const initials=name.trim().split(/\s+/u).filter(Boolean).slice(0,2).map(word=>Array.from(word)[0]).join('').toLocaleUpperCase('pt-BR');
 const tabs=[['','Resumo'],['/diagnostico','Diagnóstico'],['#contatos','Contatos'],['/reunioes','Reuniões'],['/pendencias','Tarefas'],['/financeiro','Financeiro'],['/documentos','Arquivos'],['/dashboard','Dashboard']];
 return `<section class="admin-content company-workspace"><div class="wrap">
  <div class="admin-heading company-page-heading"><h1>Empresas</h1>
   <div class="client-actions">
    ${form(req.root+'/situacao',`<button class="admin-secondary" name="status" value="${paused?'ativa':'inativa'}">${paused?'Reativar empresa':'Inativar empresa'}</button>`,req.session.csrf)}
    <a class="admin-secondary" href="${esc(req.root)}#editar-perfil">Editar perfil</a>
   </div></div>
  <div class="panel company-hero company-profile">
   <nav class="company-breadcrumb" aria-label="Caminho da página"><a href="/admin/empresas">Voltar para empresas</a></nav>
   <div class="company-profile-row">
    <span class="company-monogram" aria-hidden="true">${esc(initials)}</span>
    <div class="company-profile-identity">
     <h2>${esc(name)}</h2>
     ${profile.niche?`<p class="company-niche">${esc(profile.niche)}</p>`:''}
     <div class="company-profile-badges">${profile?.plan?`<span class="admin-badge">${esc(profile.plan)}</span>`:''}${companyStatus(paused)}</div>
     ${profile?.location||profile?.since?`<p class="company-profile-meta">
      ${profile.location?`<span>${esc(profile.location)}</span>`:''}
      ${profile.since?`<span>Cliente desde ${localDate(profile.since)}</span>`:''}</p>`:''}
     ${subtitle}
    </div>
   </div>
   ${action?`<div class="company-profile-actions">${action}</div>`:''}
   <dl class="company-profile-metrics">${metrics.map(([label,value,hint])=>
    `<div><dt>${esc(label)}</dt><dd>${esc(value||'—')}<small>${esc(hint)}</small></dd></div>`).join('')}</dl>
  </div>
  <nav class="company-tabs" aria-label="Seções da empresa">${tabs.map(([path,label])=>`<a href="${esc(req.root+path)}"${path===active?' aria-current="page"':''}>${label}</a>`).join('')}</nav>
  ${body}</div></section>`;
}
