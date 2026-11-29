import {intakeAiPanel} from './intake-ai-view.js';
import {sdrLeadPanel,sdrUrl} from './crm-sdr-view.js';
import {sdrPipeline} from './crm-sdr-settings.js';
import {area,button,currency,esc,input} from './view.js';
import {localDate} from './method.js';
import {alertKeys,canWrite,defaultWorkspace,fields,instant,kanbanPath,kanbanUrl,manager,sources,supportsAlert} from './crm-lead-data.js';

const option=(value,label,current)=>`<option value="${esc(value)}"${value===current?' selected':''}>${esc(label)}</option>`;
const select=(name,label,options,current,attrs='')=>`<label>${esc(label)}<select name="${esc(name)}" ${attrs}>${options.map(([key,text])=>option(key,text,current)).join('')}</select></label>`;
const hidden=(name,value)=>`<input type="hidden" name="${esc(name)}" value="${esc(value)}">`;
const qs=(base,query)=>base+'?'+new URLSearchParams(Object.entries(query).filter(([,value])=>Boolean(value)));
const display=value=>value?esc(value):'A definir';
const humanDate=(value,timezone)=>{
 const time=instant(value);
 return Number.isFinite(time)?new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:timezone}).format(time):'Sem registro';
};
const name=l=>l.data.name||'Lead sem nome';
const initials=value=>value.trim().split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]).join('').toLocaleUpperCase('pt-BR');
const moneyText=value=>value===null?'A definir':currency(value);
const moneyInput=value=>value===null?'':(value/100).toFixed(2).replace('.',',');
const leadAction=(state,lead,action)=>{
 const back=state.inboxBack;
 return qs(kanbanPath+'/lead/'+encodeURIComponent(lead.lead_id)+'/'+action,{...state.filters,
  ...(back?{caixa:'1',canal:back.canal,buscaCaixa:back.busca,pagina:back.pagina}:{})});
};
const link=(state,extra={})=>kanbanUrl({...state.filters,...extra});
const alertLabels={first:'Primeiro contato fora do prazo',overdue:'Follow-ups vencidos',idle:'Negócios parados',proposal:'Propostas sem retorno','return-today':'Propostas com retorno hoje'};
const originsFor=(state,lead)=>[...new Map([...Object.entries(sources),...state.originOptions,[lead.source,lead.sourceName]])];
const stageOptions=state=>state.stages.filter(s=>!s.archived_at).map(s=>[s.id,s.name]);
const leadOptions=(state,lead)=>state.stages.filter(s=>!s.archived_at&&s.id!==lead.stage_id&&
 (lead.stage_kind==='open'||(manager(state.workspace.role)&&s.kind==='open')));
const ownerOptions=state=>state.sellers.map(s=>[s.email,s.email]);
function editor(res,state,lead){
 return `<details><summary>Editar lead</summary>${res.locals.form(leadAction(state,lead,'editar'),
  hidden('version',lead.version)+input('name','Nome',name(lead))+input('company','Empresa',lead.data.company,'text',false)+
  input('phone','Telefone',lead.data.phone,'tel',false)+input('whatsapp','WhatsApp',lead.whatsapp,'tel',false)+
  input('email','E-mail',lead.data.email,'email',false)+select('source','Origem',originsFor(state,lead),lead.source)+
  (manager(state.workspace.role)?select('owner_email','Responsável',[['','Sem responsável'],...ownerOptions(state)],lead.owner_email):'')+
  input('interest','Produto ou serviço',lead.interest,'text',false)+input('estimated','Valor estimado em reais',moneyInput(lead.estimated_cents),'text',false)+
  area('next_action','Próxima ação',lead.next_action,false)+input('follow_up_on','Prazo da próxima ação',lead.follow_up_on,'date',false)+
  area('notes','Observações',lead.notes,false)+button('Salvar dados'),'kb-form')}</details>
  <details><summary>Registrar atendimento</summary>${res.locals.form(leadAction(state,lead,'atendimento'),
  hidden('version',lead.version)+select('channel','Canal',['Ligação','WhatsApp','E-mail','Reunião','Outro'].map(s=>[s,s]))+
  area('note','O que foi tratado')+input('commitment','Próxima ação ou compromisso','','text',false)+
  input('follow_up_on','Data combinada','','date',false)+
  (lead.proposal_at?'<label class="kb-checkbox"><input type="checkbox" name="proposal_reply" value="1"> O cliente respondeu à proposta</label>':'')+button('Salvar atendimento'),'kb-form')}</details>`;
}
function moveData(state,lead){
 const transitions=canWrite(state.workspace,lead)?leadOptions(state,lead):[];
 return `data-name="${esc(name(lead))}" data-version="${lead.version}" data-stage="${esc(lead.stage_id)}"
  data-move-url="${esc(leadAction(state,lead,'mover'))}" data-options="${esc(JSON.stringify(transitions.map(s=>s.id)))}"
  data-values="${esc(JSON.stringify({owner_email:lead.owner_active?lead.owner_email:'',next_action:lead.next_action,
   follow_up_on:lead.follow_up_on,interest:lead.interest,estimated_cents:moneyInput(lead.estimated_cents)}))}"`;
}
function leadDrawer(res,state,lead,history,notice){
 const rawWhatsApp=String(lead.whatsapp||'');
 const digits=rawWhatsApp.replace(/[^0-9]/g,'');
 const whatsapp=/^\d{10,11}$/.test(digits)&&!rawWhatsApp.startsWith('+')?'55'+digits:digits;
 const email=String(lead.data.email||'');
 const closed=lead.stage_kind!=='open';
 const facts=[
  ['Telefone',lead.data.phone],['WhatsApp',lead.whatsapp],['E-mail',lead.data.email],['Origem',lead.sourceName],
  ['Responsável',lead.owner_active?lead.owner_email:'Sem responsável ativo'],['Produto ou serviço',lead.interest],
  ['Valor estimado',moneyText(lead.estimated_cents)],['Etapa atual',lead.stage_name],['Data de entrada',humanDate(lead.created,state.workspace.timezone)],
  ['Último contato',humanDate(lead.last_contact_at,state.workspace.timezone)],
  ...(closed?[
   ['Data de fechamento',lead.closed_on?localDate(lead.closed_on):''],
   ...(lead.stage_kind==='won'?[['Valor final',moneyText(lead.final_cents)]]:[['Motivo da perda',lead.loss_reason]])
  ]:[['Próxima ação',lead.next_action],['Prazo',lead.follow_up_on?localDate(lead.follow_up_on):'']])
 ];
 const events=history.map(event=>{
  const d=event.data;
  const title=event.kind==='edited'&&d.note==='Lead cadastrado no CRM.'?'Lead cadastrado':event.kind==='stage'?`${d.from} → ${d.to}`:event.kind==='contact'?`Atendimento por ${d.channel}`:event.kind==='inbox'?'Fila de solicitações':'Dados atualizados';
  return `<li><strong>${esc(title)}</strong><span>${esc(humanDate(event.occurred_at,state.workspace.timezone))} · ${esc(event.actor_email)}</span>
   ${d.evidence?.messageId?`<p><a href="#sdr-msg-${Number(d.evidence.messageId)}">Mensagem de evidência ${Number(d.evidence.messageId)}</a></p>`:d.evidence?.note?`<p>${esc(d.evidence.note)}${d.evidence.appointment?' · '+esc(d.evidence.appointment):''}</p>`:''}
   ${d.note?`<p>${esc(d.note)}</p>`:''}${d.commitment?`<p>Compromisso · ${esc(d.commitment)}${d.followUp?' · '+esc(localDate(d.followUp)):''}</p>`:''}
   ${d.proposalReply?'<p>Resposta do cliente à proposta registrada.</p>':''}${d.reason?`<p>Motivo · ${esc(d.reason)}</p>`:''}${d.origin==='assistant'?'<p>Movimento sugerido pela IA e confirmado pelo usuário.</p>':''}</li>`;
 }).join('');
 return `<dialog class="kb-drawer" open data-lead-drawer data-lead-id="${esc(lead.lead_id)}" ${moveData(state,lead)} aria-labelledby="kb-lead-title">
  <div class="kb-dialog-head"><div><span class="kb-pill">${esc(lead.stage_name)}</span><h2 id="kb-lead-title">${esc(name(lead))}</h2>${lead.data.company?`<p>${esc(lead.data.company)}</p>`:''}</div>
   <a class="kb-secondary" href="${esc(state.inboxBack?sdrUrl(state.workspace.id,'',state.inboxBack):link(state,{lead:'',foco:lead.lead_id}))}">${state.inboxBack?'Voltar à caixa':'Fechar'}</a></div>
  ${notice?`<p class="notice" role="status">${esc(notice)}</p>`:''}
  <p data-drawer-status role="status" class="kb-board-status"></p>
  <dl class="kb-facts">${facts.map(([key,value])=>`<div><dt>${key}</dt><dd>${display(value)}</dd></div>`).join('')}</dl>
  <section><h3>Observações</h3><p class="kb-pre">${display(lead.notes)}</p>
   ${lead.data.challenge?`<h3>Solicitação original</h3><p class="kb-pre">${esc(lead.data.challenge)}</p>`:''}</section>
  ${state.workspace.id===defaultWorkspace?intakeAiPanel(lead.lead_id):''}
  ${canWrite(state.workspace,lead)?editor(res,state,lead):''}
  ${lead.pipeline_id===sdrPipeline?sdrLeadPanel(res,state,lead):''}
  <section><h3>Assistente comercial</h3><p class="muted">Ao analisar, o contexto registrado do lead pode ser processado pela OpenAI.</p>${res.locals.form(leadAction(state,lead,'assistente'),button('Analisar lead'),'kb-ai-form')}
   <p data-ai-status role="status"></p><div data-ai-output hidden>
    <p data-ai-source class="muted"></p><h4>Resumo do histórico</h4><p class="kb-pre" data-ai-summary></p>
    <h4>Próxima ação sugerida</h4><p class="kb-pre" data-ai-next></p>
    <p data-ai-gaps></p><button class="button" type="button" data-ai-move hidden>Revisar mudança de etapa</button>
    <label>Rascunho de WhatsApp<textarea data-draft="whatsapp" rows="5"></textarea></label>
    <button class="button" type="button" data-copy-draft="whatsapp">Copiar WhatsApp</button>
    ${canWrite(state.workspace,lead)&&/^\d{10,15}$/.test(whatsapp)?`<button class="button" type="button" data-draft-target="whatsapp" data-address="${esc(whatsapp)}">Abrir no WhatsApp</button>`:''}
    <label>Rascunho de e-mail<textarea data-draft="email" rows="6"></textarea></label>
    <button class="button" type="button" data-copy-draft="email">Copiar e-mail</button>
    ${canWrite(state.workspace,lead)&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?`<button class="button" type="button" data-draft-target="email" data-address="${esc(email)}">Abrir no aplicativo de e-mail</button>`:''}
    <p class="muted">Revise o rascunho antes de copiar ou abrir. Se enviar a mensagem, registre o atendimento no CRM.</p>
    <p data-copy-status role="status"></p>
   </div></section>
  <section><h3>Histórico</h3>
   ${closed&&(lead.next_action||lead.follow_up_on)?`<p>Follow-up anterior · ${display(lead.next_action)}${lead.follow_up_on?' · '+esc(localDate(lead.follow_up_on)):''}</p>`:''}
   ${events?`<ol class="kb-timeline">${events}</ol>`:'<p class="muted">Nenhum atendimento ou mudança registrada.</p>'}</section>
 </dialog>`;
}
function column(state,stage,leads,index){
 const cards=leads.map(lead=>{
  const transitions=canWrite(state.workspace,lead)?leadOptions(state,lead):[];
  const move=transitions.length?`<div class="kb-card-tools">
    <details><summary>Mover para etapa</summary><div class="kb-stage-menu">${transitions.map(s=>`<button type="button" data-move-to="${esc(s.id)}">${esc(s.name)}</button>`).join('')}</div></details></div>`:'';
  return `<article class="kb-card${lead.reasons.overdue?' kb-overdue':''}" id="lead-${esc(lead.lead_id)}" data-card="${esc(lead.lead_id)}"
    ${transitions.length?'data-draggable':''} ${moveData(state,lead)}>
    <div class="kb-card-identity"><span class="kb-avatar" aria-hidden="true">${esc(initials(name(lead)))}</span><div>
     <a class="kb-card-name" draggable="false" href="${esc(link(state,{lead:lead.lead_id}))}">${esc(name(lead))}</a>
     ${lead.data.company?`<p>${esc(lead.data.company)}</p>`:''}
    </div></div>
    <dl class="kb-card-meta"><div><dt>${lead.stage_kind==='won'?'Valor final':'Estimado'}</dt><dd class="kb-card-value">${esc(moneyText(lead.stage_kind==='won'?lead.final_cents:lead.estimated_cents))}</dd></div>
     <div><dt>Responsável</dt><dd class="kb-card-owner" title="${esc(lead.owner_active?lead.owner_email:'Sem responsável')}">${lead.owner_active?esc(lead.owner_email.split('@')[0]):'Sem responsável'}</dd></div>
     <div><dt>Origem</dt><dd>${esc(lead.sourceName)}</dd></div>
     <div><dt>Último contato</dt><dd>${esc(humanDate(lead.last_contact_at,state.workspace.timezone))}</dd></div></dl>
    ${lead.stage_kind==='open'?`<div class="kb-card-next"><span>Próxima ação</span><p>${lead.next_action?esc(lead.next_action):'A definir'}</p>
     ${lead.follow_up_on?`<time datetime="${esc(lead.follow_up_on)}">${esc(localDate(lead.follow_up_on))}</time>`:''}</div>`:
     `<div class="kb-card-next"><span>Fechamento</span><p>${display(lead.closed_on?localDate(lead.closed_on):'')}</p></div>`}
    ${lead.stage_kind==='open'&&!lead.last_contact_at?'<span class="kb-tag">Primeiro contato pendente</span>':''}
    ${lead.reasons.overdue?`<span class="kb-tag kb-warning">Follow-up vencido</span>`:''}
    ${move}</article>`;
 }).join('');
 return `<section class="kb-column" data-column="${esc(stage.id)}" data-kind="${esc(stage.kind)}" data-color="${index%4}"
   aria-label="${esc(stage.name)}" data-stage-config="${esc(JSON.stringify(stage))}">
   <h3>${esc(stage.name)} <span data-count>${leads.length}</span></h3>${cards||'<p class="kb-empty">Sem leads nesta etapa</p>'}</section>`;
}

function priorityList(state){
 const items=state.filtered.filter(l=>['first','overdue','proposal','idle'].some(key=>l.reasons[key]));
 return `<section class="kb-priority-panel" aria-labelledby="kb-priorities"><h2 id="kb-priorities">Prioridades de hoje <span>${items.length}</span></h2>
  ${items.length?`<ul class="kb-priorities">${items.map(l=>`<li><a href="${esc(link(state,{lead:l.lead_id}))}">${esc(name(l))}</a>
   <p>${esc(['first','overdue','proposal','idle'].map(key=>l.reasons[key]).filter(Boolean).join(' · '))}</p></li>`).join('')}</ul>`:
   '<p class="kb-priority-empty">Nenhuma prioridade nos filtros atuais.</p>'}</section>`;
}
function filters(state){
 const f=state.filters;
 const active=[f.busca,f.vendedor,f.origem,f.atrasados,f.etapa,f.inicio,f.fim].filter(Boolean).length;
 return `<details class="kb-filter-panel" data-filter-panel open><summary>Filtros${active?` <span>${active} ativos</span>`:''}</summary>
  <form class="kb-filters" action="${kanbanPath}">
  ${hidden('workspace',state.workspace.id)}${f.visao?hidden('visao',f.visao):''}
  ${input('busca','Buscar lead',f.busca,'search',false)}
  ${select('pipeline','Pipeline',state.available.map(p=>[p.id,p.name]),state.pipeline?.id)}
  ${select('vendedor','Vendedor',[['','Todos'],['sem-responsavel','Sem responsável'],...ownerOptions(state)],f.vendedor)}
  ${select('origem','Origem',[['','Todas'],...state.originOptions],f.origem)}
  <label class="kb-checkbox"><input name="atrasados" type="checkbox" value="1"${f.atrasados?' checked':''}> Follow-ups atrasados</label>
  ${f.visao?select('etapa','Etapa',[['','Todas'],...stageOptions(state)],f.etapa)+input('inicio','Entrada a partir de',f.inicio,'date',false)+input('fim','Entrada até',f.fim,'date',false):''}
  ${button('Aplicar filtros')}</form></details>`;
}
function leadershipSummary(state){
 const f=state.filters;
 const alert=alertKeys.includes(f.alerta)?f.alerta:'';
 const matching=alert?state.filtered.filter(l=>supportsAlert(l,alert,state.day)):[];
 const insight=alertKeys.map(key=>{
  const group=state.filtered.filter(l=>supportsAlert(l,key,state.day));
  return `<a class="panel admin-stat" href="${esc(link(state,{alerta:key,lead:''}))}"><span>${alertLabels[key]}</span><strong>${group.length}</strong><span>Ver leads</span></a>`;
 }).join('');
 const bottlenecks=state.stages.map(stage=>({stage,total:state.filtered.filter(l=>l.stage_id===stage.id&&l.reasons.idle).length}))
  .filter(group=>group.total).sort((a,b)=>b.total-a.total);
 const bottleneckList=bottlenecks.map(({stage,total})=>
  `<li><a href="${esc(link(state,{alerta:'idle',etapa:stage.id,lead:''}))}">${esc(stage.name)} · ${total} lead(s) parado(s)</a></li>`).join('');
 const won=state.filtered.filter(l=>l.stage_kind==='won').length,lost=state.filtered.filter(l=>l.stage_kind==='lost').length;
 const rate=won+lost?new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:1}).format(won/(won+lost)):'Sem fechamentos';
 return `<div class="kb-alerts">${insight}</div>
  ${bottleneckList?`<section class="panel admin-panel"><h3>Etapas com negócios parados</h3><ul class="kb-priorities">${bottleneckList}</ul></section>`:''}
  <p>Conversão das negociações encerradas nessa seleção · ${esc(rate)} (${won} ganhas, ${lost} perdidas)</p>
  ${alert?`<section class="panel admin-panel"><h3>${alertLabels[alert]} · ${matching.length}</h3>
   ${matching.length?`<ul class="kb-priorities">${matching.map(l=>`<li><a href="${esc(link(state,{lead:l.lead_id}))}">${esc(name(l))}</a>
    <p>${esc(l.stage_name)} · ${esc(l.reasons[alert]||'Retorno previsto para hoje')}</p></li>`).join('')}</ul>`:'<p>Nenhum lead neste alerta.</p>'}</section>`:''}`;
}
function leadership(res,state){
 const f=state.filters;
 const currentRules=state.stages.filter(s=>s.required.length).map(s=>`<li>${esc(s.name)} · ${esc(s.required.map(k=>fields[k]).join(', '))}</li>`).join('');
 const config=res.locals.form(qs(kanbanPath+'/configurar',{workspace:state.workspace.id,pipeline:state.pipeline.id}),
  input('first_hours','Primeiro contato (horas)',state.limits.first_hours,'number')+
  input('proposal_hours','Proposta sem retorno (horas)',state.limits.proposal_hours,'number')+
  input('idle_hours','Negócio parado (horas)',state.limits.idle_hours,'number')+
  select('proposal_stage','Etapa que inicia o prazo da proposta',[['','Sem etapa'],...state.stages.filter(s=>!s.archived_at&&s.kind==='open').map(s=>[s.id,s.name])],state.limits.proposal_stage)+
  select('requirement_stage','Etapa para atualizar regras',[['','Manter regras atuais'],...stageOptions(state)],'','data-requirement-stage')+
  `<fieldset><legend>Exigir antes de mover para a etapa selecionada</legend>
  ${Object.entries(fields).map(([id,label])=>`<label class="kb-checkbox"><input type="checkbox" name="required" value="${esc(id)}"> ${esc(label)}</label>`).join('')}</fieldset>`+
  button('Salvar regras'),'kb-form');
 return `<section class="kb-leadership" aria-labelledby="kb-management"><h2 id="kb-management">Visão da liderança</h2>
  <div data-kanban-summary>${leadershipSummary(state)}</div>
  <section class="panel admin-panel"><h3>Perguntar sobre o funil</h3>
   ${res.locals.form(qs(kanbanPath+'/pergunta',{...f,visao:'lideranca'}),`<label>Pergunta<input name="pergunta" maxlength="500" required
    placeholder="Quais propostas precisam de retorno hoje?"></label>`+button('Consultar CRM'),'kb-question')}
   <p data-question-status role="status"></p><p class="kb-pre" data-question-result></p><a data-question-link hidden>Conferir leads</a></section>
  <details class="panel admin-panel"><summary>Prazos e campos obrigatórios</summary>
   ${currentRules?`<ul>${currentRules}</ul>`:''}${config}</details>
 </section>`;
}
function moveDialog(res,state){
 const extras={
  owner_email:select('owner_email',fields.owner_email,[['','Selecione'],...ownerOptions(state)],''),
  next_action:input('next_action',fields.next_action,'','text',false),
  follow_up_on:input('follow_up_on',fields.follow_up_on,'','date',false),
  interest:input('interest',fields.interest,'','text',false),
  estimated_cents:input('estimated_cents',fields.estimated_cents,'','text',false)
 };
 return `<dialog class="kb-move-dialog" data-move-dialog aria-labelledby="kb-move-title">
  <h2 id="kb-move-title">Confirmar mudança de etapa</h2><p data-move-caption></p>
  <form class="kb-form" data-move-form>${hidden('_csrf',res.locals.csrf)}${hidden('version','')}${hidden('stage','')}${hidden('origin','')}
   <div data-required="reason" hidden>${area('reason','Motivo da perda','',false)}</div>
   <div data-required="final" hidden>${input('final','Valor final em reais','','text',false)}</div>
   <div data-required="closed_on" hidden>${input('closed_on','Data de fechamento',state.day,'date',false)}</div>
   ${Object.entries(extras).map(([id,control])=>`<div data-required="${id}" hidden>${control}</div>`).join('')}
   <p role="alert" data-move-error></p><div class="client-actions"><button type="button" data-cancel-move>Cancelar</button>${button('Confirmar mudança')}</div>
  </form></dialog>`;
}
function boardColumns(state){
 return state.stages.map((stage,index)=>column(state,stage,state.filtered.filter(lead=>lead.stage_id===stage.id),index)).join('');
}
function boardCounts(state){
 return `${state.filtered.length} ${state.filtered.length===1?'lead':'leads'} no quadro · ${state.stages.length} etapas`;
}
export function renderKanbanUpdate(res,state,selected,history){
 return {columns:boardColumns(state),counts:boardCounts(state),
  summary:state.filters.visao?leadershipSummary(state):priorityList(state),
  drawer:selected?leadDrawer(res,state,selected,history):''};
}
function newLeadForm(res,state,notice){
 const data=state.newDraft||{};
 return `<section class="panel admin-panel" aria-labelledby="kb-new-title"><h2 id="kb-new-title">Novo lead</h2>
  ${notice?`<p class="notice" role="alert">${esc(notice)}</p>`:''}
  ${res.locals.form(qs(kanbanPath+'/novo',{workspace:state.workspace.id,pipeline:state.pipeline.id}),
   input('name','Nome do lead',data.name)+input('company','Empresa',data.company,'text',false)+
   input('email','E-mail',data.email,'email',false)+input('phone','Telefone',data.phone,'tel',false)+
   '<p class="muted">Informe pelo menos um contato.</p>'+
   select('source','Origem',['manual','indicacao','outro'].map(key=>[key,sources[key]]),data.source||'manual')+
   (manager(state.workspace.role)?select('owner_email','Responsável',[['','Sem responsável'],...ownerOptions(state)],data.owner_email):'')+
   button('Salvar lead')+` <a class="kb-secondary" href="${esc(link(state))}">Cancelar</a>`,'kb-form')}</section>`;
}
export function renderKanban(res,state,selected,history,notice){
 const {workspace,pipeline,filters:f}=state;
 const board=`<section class="kb-pipeline" aria-labelledby="kb-pipeline-title">
  <div class="kb-pipeline-head">
   <div><h2 id="kb-pipeline-title">${esc(pipeline?.name)}</h2>
    <p data-board-counts>${boardCounts(state)}</p></div>
   <nav class="kb-pipeline-scroll" aria-label="Navegar pelas etapas">
    ${select('go_stage','Ir para etapa',[['','Selecionar'],...stageOptions(state)],'','data-board-stage')}
    <button type="button" data-board-prev aria-label="Ver etapas anteriores">←</button>
    <button type="button" data-board-next aria-label="Ver próximas etapas">→</button>
   </nav>
  </div>
  <div id="kb-columns" class="kb-board" data-board role="region" aria-label="Colunas do funil" tabindex="0">
   ${boardColumns(state)}</div>
  <p data-board-status role="status" class="kb-board-status"></p>
 </section>`;
 res.locals.page('Kanban comercial',`<link rel="stylesheet" href="/crm-kanban.css?v=4"><link rel="stylesheet" href="/crm-sdr.css"><script src="/crm-kanban.js?v=6" defer></script>
  <section class="admin-content kb-page" data-kanban${pipeline?.id===sdrPipeline?' data-sdr-live':''}><div class="wrap">
   <div class="kb-heading"><div><a class="kb-back" href="/admin/crm?workspace=${encodeURIComponent(workspace.id)}">← CRM</a>
    <h1>Kanban comercial</h1><p class="kb-workspace">${esc(workspace.name)}</p></div>
    ${pipeline?`<nav class="kb-view-switch" aria-label="Visões do Kanban">
     ${manager(workspace.role)||workspace.role==='sales'?`<a class="button" href="${esc(link(state,{novo:'1'}))}">Novo lead</a>`:''}
     <a href="${esc(sdrUrl(workspace.id))}">Caixa de entrada SDR</a>
     <a href="${esc(link(state,{visao:'',alerta:'',lead:''}))}"${!f.visao?' aria-current="page"':''}>Quadro</a>
     ${manager(workspace.role)?`<a href="${esc(link(state,{visao:'lideranca',alerta:'',lead:''}))}"${f.visao?' aria-current="page"':''}>Liderança</a>`:''}
    </nav>`:''}
   </div>
   ${pipeline&&state.newLead&&(manager(workspace.role)||workspace.role==='sales')?newLeadForm(res,state,notice):''}
   ${pipeline?`${filters(state)}${f.visao?leadership(res,state):`<div data-kanban-summary>${priorityList(state)}</div>`}
    ${board}${selected?leadDrawer(res,state,selected,history,notice):''}${moveDialog(res,state)}`:
    '<p>Nenhum pipeline ativo neste workspace.</p>'}
  </div></section>`,{themeScope:'kanban'});
}
