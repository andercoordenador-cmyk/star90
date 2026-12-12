import {intakeAiPanel} from './intake-ai-view.js';
import {agendaAbsencePanel,agendaAbsenceRoutes} from './agenda-absence.js';
import {randomUUID} from 'node:crypto';
import {rateLimit} from 'express-rate-limit';
import {supportInbox,updateSupportRequest} from './support.js';
import {itflowQueueOwnsStatus,itflowRecoveryReference,linkITFlowSupport} from './itflow-support.js';
import {all,get,run,tx} from './db.js';
import {defaultWorkspace,recordInboxEvent} from './crm-lead-data.js';
import {open,negotiating} from './finance.js';
import {dateOK,localDate,today,timeGreeting} from './method.js';
import {embeddedEnabled} from './video.js';
import {button,currency,esc,input,statusNames,companyStatus,companyActivity,isConsultant} from './view.js';
import {cnpjMessages,lookupCnpj} from './cnpj-lookup.js';

const projectUrl=id=>'/admin/projetos/'+encodeURIComponent(id);
const billUrl=b=>projectUrl(b.project)+'/financeiro/'+encodeURIComponent(b.id);
const link=(href,label,cls='')=>`<a class="${cls}" href="${esc(href)}">${esc(label)}</a>`;
const empty=message=>`<p class="muted">${esc(message)}</p>`;
const stat=(label,value)=>`<div class="panel admin-stat"><span>${label}</span><strong>${value}</strong></div>`;
const total=rows=>currency(rows.reduce((sum,b)=>sum+b.data.cents,0));
const text=value=>typeof value==='string'?value:'';
const select=(label,name,options,value)=>`<label>${label}<select name="${name}">${options.map(([key,title])=>`<option value="${esc(key)}"${key===value?' selected':''}>${esc(title)}</option>`).join('')}</select></label>`;
const panel=(title,body,action='')=>`<div class="panel admin-panel"><div class="admin-panel-head"><h2>${title}</h2>${action}</div>${body}</div>`;
const rows=(items,render,message)=>items.length?`<ul class="admin-list">${items.map(item=>`<li>${render(item)}</li>`).join('')}</ul>`:empty(message);
const table=(heads,body,message)=>body.length?`<div class="panel admin-table" role="region" aria-label="${heads[0]} e detalhes" tabindex="0"><table><thead><tr>${heads.map(head=>`<th scope="col">${head}</th>`).join('')}</tr></thead><tbody>${body.join('')}</tbody></table></div>`:empty(message);
const cells=(...values)=>'<tr>'+values.map(value=>`<td>${value}</td>`).join('')+'</tr>';
const query=(url,params)=>url+'?'+new URLSearchParams(params);
function page(res,title,body,action=''){
 res.locals.page(title,`<section class="admin-content"><div class="wrap"><div class="admin-heading"><h1>${title}</h1>${action}</div>${body}</div></section>`);
}
function tabs(path,options,active){
 return `<nav class="admin-tabs" aria-label="Filtrar por situação">${options.map(([key,label])=>`<a href="${esc(query(path,{status:key}))}"${active===key?' aria-current="page"':''}>${esc(label)}</a>`).join('')}</nav>`;
}
function choice(options,value){
 return options.some(([key])=>key===value)?value:options[0][0];
}
function projects(){
 return all(`SELECT p.*, (SELECT group_concat(email, ', ') FROM users WHERE project=p.id) AS contacts,
   (SELECT max(at) FROM history WHERE project=p.id) AS activity,
   f.data AS followup FROM projects p
   LEFT JOIN records f ON f.project=p.id AND f.kind='companyFollowup' AND f.key='main'
   ORDER BY p.name COLLATE NOCASE`);
}
const bills=()=>all(`SELECT b.*,p.name FROM bills b JOIN projects p ON p.id=b.project
 ORDER BY json_extract(b.data,'$.due'),b.id`).map(b=>({...b,data:JSON.parse(b.data)}));
const legacyLeadScope=`FROM leads l JOIN crm_lead_pipeline p ON p.lead_id=l.id AND p.workspace_id=?
 JOIN crm_memberships m ON m.workspace_id=p.workspace_id AND m.user_email=? AND m.active=1
 JOIN crm_workspaces w ON w.id=p.workspace_id AND w.active=1
 JOIN jobs j ON j.id='lead:'||l.id AND j.kind='lead'
 WHERE (m.role IN ('owner','admin') OR (m.role='sales' AND p.owner_email=m.user_email))`;
const leads=email=>all(`SELECT l.*,j.status AS status ${legacyLeadScope} ORDER BY l.created DESC,l.id`,defaultWorkspace,email)
 .map(l=>({...l,data:JSON.parse(l.data)}));
const meetings=(includePending=false)=>all(`SELECT r.project,r.data,p.name,r.kind FROM records r JOIN projects p ON p.id=r.project
 WHERE r.key='main' AND json_extract(r.data,'$.start') IS NOT NULL AND
 (r.kind='videoCall' OR (?=1 AND r.kind='calendarPending' AND coalesce(json_extract(r.data,'$.completed'),0)=0))
 ORDER BY json_extract(r.data,'$.start'),p.name`,includePending?1:0).map(r=>({...r,...JSON.parse(r.data)})).filter(m=>typeof m.start==='string'&&dateOK(m.start.slice(0,10)));
const companyCreatePath='/admin/empresas?nova=1#cadastro';
const companyLookupPath='/admin/empresas/cnpj';
const companyLookupLimit=rateLimit({windowMs:15*60_000,limit:10,handler:(_req,res)=>res.locals.go(companyCreatePath,'Limite de consultas atingido. Você ainda pode cadastrar a empresa manualmente.')});
const createCompany=()=>link(companyCreatePath,'+ Nova empresa','button');

async function lookupCompany(req,res){
 const raw=text(req.body.cnpj).trim().slice(0,300);
 const result=await lookupCnpj(raw);
 req.session.newCompany=result.status==='found'?result:{cnpj:raw};
 res.locals.go(companyCreatePath,cnpjMessages[result.status]||'Confira os dados antes de cadastrar a empresa.');
}

function companyRegistration(req,res){
 const company=req.session.newCompany||{};
 delete req.session.newCompany;
 const lookup=res.locals.form(companyLookupPath,input('cnpj','CNPJ para consultar',company.cnpj)+button('Consultar CNPJ'),'');
 const registration=res.locals.form('/admin/projetos',
  input('name','Nome da empresa',company.name)+
  input('legalName','Razão social',company.legalName,'text',false)+
  input('cnpj','CNPJ',company.cnpj,'text',false)+
  input('location','Cidade e estado',company.location,'text',false)+
  input('industry','Atividade principal',company.industry,'text',false)+button('Cadastrar empresa'),'company-profile-form');
 const source=company.source?`<p class="muted">Fonte cadastral: <a href="${esc(company.source)}">${esc(company.sourceName||'BrasilAPI')}</a></p>`:'';
 return `<div id="cadastro">${panel('Nova empresa',`<p class="muted">Consulte os dados cadastrais públicos ou preencha o cadastro manualmente.</p>${lookup}${source}${registration}`,link('/admin/empresas','Cancelar','admin-action'))}</div>`;
}
const detail=(title,subtitle)=>`<div><strong>${esc(title)}</strong><span class="admin-meta">${esc(subtitle)}</span></div>`;
const meetingTime=m=>m.start.slice(11,16)+(m.end?'–'+m.end.slice(11,16):'');
function meetingRow(m,embedded){
 const path=projectUrl(m.project);
 const action=m.room&&embedded?link(path+'/videochamada','Abrir sala','admin-action'):
  m.url?link(path+'/reunioes','Acessar reunião','admin-action'):'';
 return `<div class="overview-meeting">
  <time datetime="${esc(m.start)}">${esc(meetingTime(m))}</time>
  ${link(path+'/reunioes',m.name,'admin-action')}
  <span class="admin-meta">${m.kind==='calendarPending'?'Link em preparação':'Agendada'}</span>
  ${action}
 </div>`;
}
const requestsInbox=email=>[...leads(email),...supportInbox()].sort((a,b)=>b.created.localeCompare(a.created)||b.id.localeCompare(a.id));
const financeFilters=[['em-aberto','Em aberto'],['pagas','Pagas'],['em-negociacao','Em negociação'],['outros','Outros status']];
const leadFilters=[['pending','Novas'],['handling','Em atendimento'],['done','Concluídas']];
const documentDate=new Intl.DateTimeFormat('pt-BR',{
 timeZone:'America/Sao_Paulo',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'
});
const pendingDocuments=()=>all(`SELECT d.id,d.project,d.title,d.created,p.name FROM documents d
  JOIN projects p ON p.id=d.project WHERE d.status='pending' ORDER BY d.created DESC,d.id DESC`);
function documentQueue(pending){
 if(!pending.length)return '';
 const badge=`<span class="admin-badge" aria-label="${pending.length} pendente(s)">${pending.length}</span>`;
 return panel('Documentos para analisar',rows(pending,d=>{
  const date=documentDate.format(new Date(d.created.replace(' ','T')+'Z'));
  return detail(d.title,d.name+' · '+date)+link(projectUrl(d.project)+'/documentos/'+d.id,'Analisar envio','admin-action');
 },''),badge);
}
const overviewAgendaFilters=[['todas','Todas'],['agendadas','Agendadas'],['em-preparacao','Link em preparação']];
const inboxMonth=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'});
function overview(req,res){
 const companies=projects();
 const day=today();
 const documents=pendingDocuments();
 const count=documents.length;
 const documentsButton=`<a class="button admin-documents-link" href="/admin/documentos">Documentos${count?` <span aria-label="${count} ${count===1?'pendente':'pendentes'}">${count}</span>`:''}</a>`;
 const actions=`<div class="client-actions">${documentsButton}${createCompany()}</div>`;
 const allBills=bills();
 const openBills=allBills.filter(b=>open(b)&&!negotiating(b));
 const scheduled=meetings(true);
 const current=scheduled.filter(m=>m.start.slice(0,10)===day);
 const readyToday=current.filter(m=>m.kind==='videoCall').length;
 const linksToday=current.length-readyToday;
 const overdue=openBills.filter(b=>b.status==='overdue'||b.data.due<day);
 const requests=requestsInbox(req.user.email);
 const inbox=requests.filter(l=>l.status==='pending');
 const diagnostics=all(`SELECT p.id,p.name FROM records r JOIN projects p ON p.id=r.project
  WHERE r.kind='diagnostic' AND r.key='main' AND json_extract(r.data,'$.status')='submitted' ORDER BY p.name`);
 const priorities=diagnostics.length+inbox.length;
 const active=companies.filter(p=>!p.paused);
 const pending=[
  ...overdue.slice(0,5).map(b=>['Cobrança vencida',b.name,billUrl(b),'Ver cobrança']),
  ...diagnostics.slice(0,5).map(p=>['Diagnóstico para revisar',p.name,projectUrl(p.id)+'/diagnostico','Revisar']),
  ...inbox.slice(0,5).map(l=>[l.support?'Nova solicitação de suporte':'Nova solicitação',l.data.company,query('/admin/solicitacoes',{id:l.id}),'Ver solicitação'])
 ];
 const attention=all("SELECT kind,status,tries FROM jobs WHERE status IN ('failed','pending') AND kind!='lead' ORDER BY tries DESC LIMIT 20");
 const automations=rows(attention,j=>detail(j.kind,`${j.status==='failed'?'Falhou':'Aguardando'} · ${j.tries} tentativa(s)`),'Nenhuma pendência de entrega.');
 const periods=Array.from({length:12},(_,i)=>{
  const date=monthStart(day,-i);
  return [date.slice(0,7),formatDate(date,{month:'long',year:'numeric'})];
 });
 const month=choice(periods,req.query.mes);
 const agendaFilter=choice(overviewAgendaFilters,req.query.agenda);
 const monthIndex=periods.findIndex(([value])=>value===month);
 const periodLink=(index,label,arrow)=>periods[index]?
  `<a class="overview-period-arrow" aria-label="${label}" href="${esc(query('/admin',{mes:periods[index][0],agenda:agendaFilter}))}#indicadores-painel">${arrow}</a>`:'';
 const visibleMeetings=current.filter(m=>agendaFilter==='todas'||
  (agendaFilter==='em-preparacao'?m.kind==='calendarPending':m.kind==='videoCall'));
 const embedded=visibleMeetings.some(m=>m.room)&&embeddedEnabled();
 const agendaFilters=`<nav class="admin-tabs overview-filters" aria-label="Filtrar agenda de hoje">${overviewAgendaFilters.map(([key,label])=>
  `<a href="${esc(query('/admin',{mes:month,agenda:key}))}#agenda-hoje"${key===agendaFilter?' aria-current="page"':''}>${label}</a>`).join('')}</nav>`;
 const agendaRows=rows(visibleMeetings,m=>meetingRow(m,embedded),
  agendaFilter==='todas'?'Nenhuma reunião na agenda de hoje.':'Nenhuma reunião para este filtro.');
 const monthMeetings=scheduled.filter(m=>m.start.startsWith(month));
 const monthBills=allBills.filter(b=>text(b.data.due).startsWith(month));
 const monthRequests=requests.filter(l=>{
  if(l.support)return false;
  const date=new Date(l.created.includes('T')?l.created:l.created.replace(' ','T')+'Z');
  return Number.isFinite(date.getTime())&&inboxMonth.format(date)===month;
 }).length;
 const monthly=[
  ['Reuniões agendadas',monthMeetings.filter(m=>m.kind==='videoCall').length,'agenda'],
  ['Links em preparação',monthMeetings.filter(m=>m.kind==='calendarPending').length,'links'],
  ['Solicitações comerciais recebidas',monthRequests,'requests'],
  ['Cobranças com vencimento no mês',monthBills.length,'billing']
 ];
 const periodForm=`<form action="/admin#indicadores-painel" class="overview-period">
  <input type="hidden" name="agenda" value="${agendaFilter}">
  ${select('Período','mes',periods,month)}
  <button class="admin-secondary" type="submit">Aplicar</button>
 </form>`;
 const daily=[
  ['Agenda de hoje',current.length,`${readyToday} agendadas · ${linksToday} em preparação`,'Ver compromissos','#agenda-hoje','agenda'],
  ['Cobranças vencidas',overdue.length,`${total(overdue)} em atraso`,'Ver cobranças','/admin/financeiro','billing'],
  ['Prioridades de atendimento',priorities,`${inbox.length} novas solicitações · ${diagnostics.length} diagnósticos para revisar`,'Ver prioridades','#prioridades-painel','requests']
 ];
 const readiness=current.length?Math.round(100*readyToday/current.length):0;
 const snapshot=[
  ['Empresas ativas',active.length,'Ver empresas','/admin/empresas?status=ativas'],
  ['Cobranças em aberto',total(openBills),'Ver financeiro','/admin/financeiro'],
  ['Novas solicitações',inbox.length,'Ver solicitações','/admin/solicitacoes'],
  ['Documentos em análise',count,'Ver documentos','/admin/documentos']
 ];
 const portfolio=active.filter(p=>p.followup||p.activity).sort((a,b)=>text(b.activity).localeCompare(text(a.activity))).slice(0,5);
 const fullDate=formatDate(day,{dateStyle:'full'});
 const consultant=isConsultant(req.user.email);
 res.locals.page('Início',`<section class="admin-content admin-overview"><div class="wrap">
  <div class="admin-heading"><div class="admin-welcome"><p class="overview-label">Painel comercial</p>
   <h1>${esc(timeGreeting())}${consultant?', Anderson':''}</h1><p class="admin-meta"><time datetime="${day}">${esc(fullDate)}</time></p></div>${actions}</div>
  <section class="overview-dayline" aria-label="Resumo operacional">
   ${daily.map(([label,value,summary,action,url,accent])=>`<article class="panel overview-card overview-accent-${accent}">
    <h2>${label}</h2><strong class="overview-number">${value}</strong><p>${esc(summary)}</p>${link(url,action,'admin-action')}
   </article>`).join('')}
   <article class="panel overview-card overview-readiness"><h2>Agenda preparada</h2>
    <div class="overview-ring" style="--overview-progress:${readiness}%" aria-hidden="true"><strong>${current.length?readiness+'%':'—'}</strong></div>
    <p>${current.length?`${readyToday} de ${current.length} compromissos agendados`:'Sem compromissos para hoje'}</p>
   </article>
  </section>
  <div id="indicadores-painel">${panel('Indicadores do mês',`
   <dl class="admin-overview-totals">${monthly.map(([label,value,accent])=>`<div class="overview-accent-${accent}"><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`,
   `<div class="overview-period-row">${periodLink(monthIndex+1,'Mês anterior','‹')}${periodForm}${periodLink(monthIndex-1,'Mês seguinte','›')}</div>`)}</div>
  <div class="overview-work">
   <div id="agenda-hoje">${panel('Compromissos de hoje',`<p class="admin-meta">${current.length} ${current.length===1?'compromisso':'compromissos'} · Horário de Brasília</p>${agendaFilters}${agendaRows}`,link(calendarUrl('dia',day),'Ver agenda','admin-action'))}</div>
   <div id="prioridades-painel">${panel('Fila de prioridades',`<p class="admin-meta">${overdue.length+priorities} itens nas filas de cobrança, diagnóstico e atendimento</p>`+
    rows(pending,([title,company,url,action])=>detail(title,company)+link(url,action,'admin-action'),'Nenhuma pendência para revisar.'))}</div>
  </div>
  <div class="admin-overview-metrics" role="group" aria-label="Situação atual">${snapshot.map(([label,value,action,url])=>
   `<div class="panel admin-stat"><span>${label}</span><strong>${value}</strong>${link(url,action,'admin-action')}</div>`
  ).join('')}</div>
  ${panel('Empresas em acompanhamento',rows(portfolio,p=>{
   const {stage,nextAction,due}=JSON.parse(p.followup||'{}');
   return detail(p.name,[stage,nextAction,dateOK(due)?localDate(due):''].filter(Boolean).join(' · ')||'Ver histórico e próximos passos na ficha.')+
    link(projectUrl(p.id),'Abrir ficha','admin-action');
  },'Nenhuma empresa ativa com acompanhamento registrado.'),link('/admin/empresas','Ver empresas','admin-action'))}
  ${documentQueue(documents)}
  ${panel('Automações que exigem atenção',automations)}
 </div></section>`);
}
function companies(req,res){
 const q=text(req.query.q).trim().slice(0,300);
 const status=req.query.status==='pausadas'?'inativas':text(req.query.status);
 const normalize=value=>value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('pt-BR');
 const list=projects().filter(p=>normalize(p.name).includes(normalize(q))&&
  (status==='ativas'?!p.paused:status==='inativas'?p.paused:true));
 const filters=`<form class="admin-filters admin-company-filters" action="/admin/empresas"><label>Buscar por nome<input type="search" name="q" value="${esc(q)}" maxlength="300" placeholder="Digite o nome da empresa"></label>${select('Situação','status',[['','Todas'],['ativas','Ativas'],['inativas','Inativas']],status)}<button class="admin-secondary">Aplicar filtros</button></form>`;
 const data=list.map(p=>{
  const {stage,nextAction,due}=JSON.parse(p.followup||'{}');
  return cells(link(projectUrl(p.id),p.name+' →','admin-action'),esc(p.contacts||'Sem contatos'),
   companyStatus(p.paused),companyActivity(p.activity),esc(stage||'—'),esc(nextAction||'—'),
   dateOK(due)?localDate(due):'—');
 });
 const create=req.query.nova==='1'?companyRegistration(req,res):'';
 page(res,'Empresas',create+filters+table(['Empresa','Contatos','Situação','Última atividade','Etapa do atendimento','Próxima ação','Prazo'],data,'Nenhuma empresa encontrada.'),link('/admin/empresas/inteligencia','Inteligência empresarial','admin-secondary')+' '+createCompany());
}
const contactsPath='/admin/decisores';
const birthdaysPath='/admin/aniversariantes';
const contactRoles=['Sócio','Decisor','Sócio e decisor'];
const contactList=()=>all(`SELECT c.*, p.name AS company FROM portfolio_contacts c
 JOIN projects p ON p.id=c.project ORDER BY c.name COLLATE NOCASE, p.name COLLATE NOCASE, c.id`);
const birthdayLabel=value=>value?value.slice(3)+'/'+value.slice(0,2):'—';
function portfolioContacts(req,res){
 const contacts=contactList();
 const selected=contacts.find(contact=>contact.id===req.query.editar);
 const list=projects();
 const fields=`${input('name','Nome',selected?.name)}
  ${select('Empresa','project',[['','Selecione'],...list.map(p=>[p.id,p.name])],selected?.project||'')}
  ${select('Vínculo','role',contactRoles.map(role=>[role,role]),selected?.role||contactRoles[0])}
  ${input('email','E-mail (opcional)',selected?.email,'email',false)}
  ${input('birthday','Aniversário (DD/MM, opcional)',selected?.birthday?birthdayLabel(selected.birthday):'','text',false)}`;
 const editor=list.length?panel(selected?'Editar contato':'Cadastrar contato',res.locals.form(contactsPath,
  (selected?`<input type="hidden" name="id" value="${esc(selected.id)}">`:'')+fields+button('Salvar contato'),
  'admin-contact-form'),selected?link(contactsPath,'Cancelar','admin-action'):''):
  panel('Cadastrar contato',empty('Cadastre uma empresa para vincular o contato.'),createCompany());
 const data=contacts.map(c=>cells(esc(c.name),link(projectUrl(c.project),c.company,'admin-action'),esc(c.role),
  esc(c.email||'—'),birthdayLabel(c.birthday),link(query(contactsPath,{editar:c.id}),'Editar','admin-action')));
 page(res,'Sócios e decisores',editor+table(['Nome','Empresa','Vínculo','E-mail','Aniversário','Ação'],data,'Nenhum sócio ou decisor cadastrado.'));
}
function savePortfolioContact(req,res){
 const id=text(req.body.id);
 const project=text(req.body.project);
 const name=text(req.body.name).trim();
 const role=text(req.body.role);
 const email=text(req.body.email).trim();
 const rawBirthday=text(req.body.birthday).trim();
 const match=/^(\d{2})\/(\d{2})$/.exec(rawBirthday);
 const birthday=match?`${match[2]}-${match[1]}`:'';
 const back=id?query(contactsPath,{editar:id}):contactsPath;
 if(!name||name.length>300||!contactRoles.includes(role)||!get('SELECT id FROM projects WHERE id=?',project)
  ||email.length>300||(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  ||(rawBirthday&&(!birthday||!dateOK('2000-'+birthday)))){
  return res.locals.go(back,'Confira o nome, a empresa, o vínculo, o e-mail e a data no formato DD/MM.');
 }
 if(id){
  const result=run('UPDATE portfolio_contacts SET project=?,name=?,role=?,email=?,birthday=? WHERE id=?',project,name,role,email,birthday,id);
  if(!result.changes)return res.locals.go(contactsPath,'Contato não encontrado.');
 }else{
  run('INSERT INTO portfolio_contacts (id,project,name,role,email,birthday) VALUES (?,?,?,?,?,?)',randomUUID(),project,name,role,email,birthday);
 }
 return res.locals.go(contactsPath,'Contato salvo.');
}
function portfolioBirthdays(_req,res){
 const day=today().slice(5);
 const entries=contactList().filter(contact=>contact.birthday).sort((a,b)=>
  Number(a.birthday<day)-Number(b.birthday<day)||a.birthday.localeCompare(b.birthday));
 const data=entries.map(c=>cells(birthdayLabel(c.birthday),esc(c.name),link(projectUrl(c.project),c.company,'admin-action'),esc(c.role)));
 page(res,'Aniversariantes',table(['Dia e mês','Nome','Empresa','Vínculo'],data,'Nenhum aniversário cadastrado.'),
  link(contactsPath,'Gerenciar contatos','button'));
}
const dateString=date=>date.toISOString().slice(0,10);
function addDays(day,days){
 const date=new Date(day+'T12:00:00Z');
 date.setUTCDate(date.getUTCDate()+days);
 return dateString(date);
}
const agendaPath='/admin/agenda';
const calendarViews=[['mes','Mês'],['semana','Semana'],['dia','Dia'],['ano','Ano']];
const dayNames=['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];
const calendarUrl=(view,date,search='')=>query(agendaPath,{visao:view,data:date,...(search?{q:search}:{})});
const weekStart=day=>addDays(day,-((new Date(day+'T12:00:00Z').getUTCDay()+6)%7));
const consecutiveDays=(start,count)=>Array.from({length:count},(_,i)=>addDays(start,i));
const formatDate=(date,options)=>new Intl.DateTimeFormat('pt-BR',{...options,timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
function monthStart(day,offset=0){
 const date=new Date(day.slice(0,7)+'-01T12:00:00Z');
 date.setUTCMonth(date.getUTCMonth()+offset);
 return dateString(date);
}
function calendarEvent(meeting){
 return `<div class="admin-calendar-event">${detail(meeting.name,meetingTime(meeting))}</div>`;
}
function agendaCards(meetings,view,selected,now){
 const period={dia:'do dia',semana:'da semana',mes:'do mês',ano:'do ano'}[view];
 const title=view==='dia'?formatDate(selected,{day:'numeric',month:'long'}):'Reuniões '+period;
 const date=view==='dia'?'para '+localDate(selected):'para este período';
 return `<aside class="admin-agenda-cards" aria-label="Reuniões do período">
  <div class="agenda-day-heading"><span>${view==='dia'&&selected===now?'Hoje':'Agenda'}</span><h2>${esc(title)}</h2>
  <p class="admin-meta">${meetings.length} ${meetings.length===1?'reunião':'reuniões'} ${period}</p></div>
  ${meetings.length?meetings.map(meeting=>{
   const day=formatDate(meeting.start.slice(0,10),{day:'numeric',month:'short'});
   return `<article class="admin-agenda-card"><h3>${esc(meeting.name)}</h3>
    <p class="admin-meta">${esc(day+' · '+meetingTime(meeting))}</p>
    ${meeting.kind==='calendarPending'?'<p class="admin-meta">Link em preparação</p>':''}
    ${link(projectUrl(meeting.project)+'/reunioes','Abrir agenda','admin-action')}</article>`;
  }).join(''):`<div class="admin-agenda-card"><h3>Reuniões ${period}</h3><p class="admin-meta">Nenhuma reunião agendada ${date}.</p></div>`}
 </aside>`;
}
function calendarGrid(view,selected,now,list,search){
 if(view==='ano'){
  return `<div class="admin-calendar-year">${Array.from({length:12},(_,index)=>{
   const month=selected.slice(0,4)+'-'+String(index+1).padStart(2,'0');
   const count=list.filter(m=>m.start.startsWith(month)).length;
   return `<a href="${esc(calendarUrl('mes',month+'-01',search))}"><strong>${formatDate(month+'-01',{month:'long'})}</strong>
    <span>${count} ${count===1?'reunião':'reuniões'}</span></a>`;
  }).join('')}</div>`;
 }
 const byDay=new Map();
 for(const meeting of list){
  const day=meeting.start.slice(0,10);
  if(!byDay.has(day))byDay.set(day,[]);
  byDay.get(day).push(meeting);
 }
 const events=day=>byDay.get(day)||[];
 const current=day=>day===now?' data-today':'';
 if(view==='mes'){
  const first=monthStart(selected);
  const last=addDays(monthStart(selected,1),-1);
  const start=weekStart(first);
  const end=addDays(weekStart(last),6);
  const html=[];
  for(let day=start;day<=end;day=addDays(day,7)){
   html.push('<tr>'+consecutiveDays(day,7).map(date=>`<td${current(date)}${date.slice(0,7)!==first.slice(0,7)?' data-other-month':''}>
    <a class="admin-calendar-date" href="${esc(calendarUrl('dia',date,search))}" aria-label="${localDate(date)}">${Number(date.slice(8))}</a>
    ${events(date).map(calendarEvent).join('')}</td>`).join('')+'</tr>');
  }
  return `<table class="admin-calendar-month"><thead><tr>${dayNames.map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${html.join('')}</tbody></table>`;
 }
 const days=view==='dia'?[selected]:consecutiveDays(weekStart(selected),7);
 const hourOf=m=>Number(m.start.slice(11,13));
 const hours=days.flatMap(events).map(hourOf).filter(hour=>Number.isInteger(hour)&&hour>=0&&hour<24);
 const first=Math.min(8,...hours);
 const last=Math.max(18,...hours);
 const headers=days.map(day=>`<th scope="col"${current(day)}>${link(calendarUrl('dia',day,search),formatDate(day,{weekday:'short',day:'numeric',month:'short'}))}</th>`).join('');
 const html=Array.from({length:last-first+1},(_,index)=>{
  const hour=first+index;
  return `<tr><th scope="row">${String(hour).padStart(2,'0')}:00</th>${days.map(day=>`<td${current(day)}>${events(day).filter(m=>hourOf(m)===hour).map(calendarEvent).join('')}</td>`).join('')}</tr>`;
 });
 return `<table class="admin-calendar-time${view==='dia'?' admin-calendar-single':''}"><thead><tr><th scope="col">Hora</th>${headers}</tr></thead><tbody>${html.join('')}</tbody></table>`;
}
function agenda(req,res){
 const requested=text(req.query.data)||text(req.query.semana);
 const now=today();
 const selected=dateOK(requested)&&requested>='1900-01-01'&&requested<='9999-11-30'?requested:now;
 const view=calendarViews.some(([key])=>key===req.query.visao)?req.query.visao:req.query.semana?'semana':requested?'dia':'mes';
 const label=calendarViews.find(([key])=>key===view)[1];
 const search=text(req.query.q).trim().slice(0,120);
 const normalize=value=>value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('pt-BR');
 const needle=normalize(search);
 const list=meetings(true).filter(meeting=>normalize(meeting.name).includes(needle));
 const month=selected.slice(0,7);
 const monthCount=list.filter(meeting=>meeting.start.startsWith(month)).length;
 const yearStart=selected.slice(0,4)+'-01-01';
 const step=direction=>view==='ano'?monthStart(yearStart,direction*12):view==='mes'?monthStart(selected,direction):addDays(selected,direction*(view==='dia'?1:7));
 const periodLink=(day,icon,description)=>`<a class="admin-calendar-control" href="${esc(calendarUrl(view,day,search))}" aria-label="${description}">${icon}</a>`;
 const state=`<input type="hidden" name="visao" value="${view}"><input type="hidden" name="data" value="${selected}">`;
 const toolbar=`<div class="admin-calendar-toolbar">
  <div class="agenda-period"><h2>${formatDate(selected,{month:'long',year:'numeric'})}</h2>
  <p class="admin-meta">${monthCount} ${monthCount===1?'reunião':'reuniões'} no mês · Horário de Brasília</p></div>
  <div class="agenda-controls"><form class="agenda-search" action="${agendaPath}">${state}
   <input type="search" name="q" value="${esc(search)}" aria-label="Buscar na agenda" placeholder="Buscar na agenda" maxlength="120">
   <button class="admin-secondary">Buscar</button></form>
  <nav class="agenda-view-list" aria-label="Visualizações da agenda">${calendarViews.map(([key,title])=>
   `<a href="${esc(calendarUrl(key,selected,search))}"${key===view?' aria-current="page"':''}>${title}</a>`).join('')}</nav>
  <nav aria-label="Navegar pelas datas">${periodLink(step(-1),'‹','Período anterior')}${periodLink(now,'Hoje','Ir para hoje')}${periodLink(step(1),'›','Próximo período')}</nav>
  </div></div>`;
 const dayFirst=view==='dia'||view==='mes';
 const first=view==='ano'?yearStart:view==='semana'?weekStart(selected):selected;
 const end=view==='ano'?monthStart(yearStart,12):addDays(first,view==='semana'?7:1);
 const cards=agendaCards(list.filter(meeting=>{
  const day=meeting.start.slice(0,10);
  return day>=first&&day<end;
 }),dayFirst?'dia':view,selected,now);
 const picker=projectPicker(agendaPath,'Agendar reunião','/reunioes',req.query.empresa,
  state+`<input type="hidden" name="q" value="${esc(search)}">`);
 const calendar=`<div class="admin-calendar-grid" role="region" aria-label="Calendário · ${label}" tabindex="0">${calendarGrid(view,selected,now,list,search)}</div>`;
 const layout=dayFirst?`${cards}<details class="agenda-calendar-disclosure">
  <summary>${view==='mes'?'Ver calendário do mês':'Ver grade de horários'}</summary>${calendar}</details>`:calendar+cards;
 page(res,'Agenda',`<div class="panel admin-agenda agenda-workspace" data-agenda-view="${view}"${dayFirst?' data-agenda-list-first':''}>${toolbar}
  <div class="admin-agenda-layout">${layout}</div></div>
  <div id="agendar">${panel('Agendar reunião',picker)}</div>
  <div id="ausencias">${panel('Minhas ausências',agendaAbsencePanel(res,req.user.email))}</div>`,
  `<div class="client-actions">${link('#ausencias','Marcar ausência','admin-secondary')}${link('#agendar','Novo compromisso','button')}</div>`);
}
function projectPicker(url,label,suffix,selected,fields=''){
 const list=projects();
 const company=list.find(p=>p.id===selected);
 if(company)return `<p>${link(projectUrl(company.id)+suffix,label+' · '+company.name,'button')}</p>`;
 if(!list.length)return empty('Cadastre uma empresa para continuar.')+createCompany();
 return `<form class="admin-filters" action="${url}">${fields}${select('Empresa','empresa',list.map(p=>[p.id,p.name]),'')}${button('Continuar')}</form>`;
}
function finances(req,res){
 const active=choice(financeFilters,req.query.status);
 const day=today();
 const list=bills();
 const groups={
  'em-aberto':list.filter(b=>open(b)&&!negotiating(b)),
  pagas:list.filter(b=>b.status==='paid'),
  'em-negociacao':list.filter(negotiating),
  outros:list.filter(b=>!open(b)&&b.status!=='paid'&&!negotiating(b))
 };
 const metrics=`<div class="admin-stats">${financeFilters.slice(0,3).map(([key,label])=>stat(label,total(groups[key]))).join('')}</div>`;
 const data=groups[active].map(b=>{
  const overdue=b.status==='overdue'||b.status==='pending'&&b.data.due<day;
  const status=negotiating(b)?'Em negociação':overdue?'Vencida':statusNames[b.status]||b.status;
  return cells(esc(b.name),esc(b.data.service),localDate(b.data.due),currency(b.data.cents),
   `<span class="admin-badge${overdue?' is-overdue':''}">${esc(status)}</span>`,link(billUrl(b),'Ver cobrança','admin-action'));
 });
 page(res,'Financeiro',empty('Asaas Sandbox · Ambiente de teste')+metrics+tabs('/admin/financeiro',financeFilters,active)+
  table(['Empresa','Serviço','Vencimento','Valor','Status','Ação'],data,'Nenhuma cobrança nesta situação.')+
  `<div id="nova">${panel('Nova cobrança',projectPicker('/admin/financeiro','Abrir cadastro','/financeiro#nova-cobranca',req.query.empresa))}</div>`,
  `<div class="client-actions">${link('#nova','+ Nova cobrança','button')}</div>`);
}
function supportIntegration(selected,res,active){
 if(selected.itflowState==='linked')return `<p>Chamado ITFlow ${esc(selected.itflowReference)}. A situação é atualizada pelo ITFlow.</p>${selected.itflowCheckFailed?'<p>A última atualização falhou. A fila exibe a última situação confirmada.</p>':''}`;
 if(selected.itflowState==='queued'||selected.itflowState==='creating')return '<p>Chamado aguardando envio ao ITFlow.</p>';
 if(selected.itflowState!=='review')return '';
 const supportId=selected.id.slice('suporte:'.length);
 return `<p>Envio ao ITFlow sem confirmação. Procure pela referência <strong>${esc(itflowRecoveryReference(supportId))}</strong> antes de vincular o chamado.</p>`+
  res.locals.form('/admin/solicitacoes/'+encodeURIComponent(selected.id),
  `<input type="hidden" name="back" value="${esc(active)}"><label>ID do chamado no ITFlow<input name="ticket" inputmode="numeric" pattern="[0-9]+" required></label>
   <button class="button" name="action" value="itflow-link">Vincular chamado existente</button>`,'');
}
function requests(req,res){
 const list=requestsInbox(req.user.email);
 if(req.query.id!==undefined&&!list.some(item=>item.id===req.query.id))return res.sendStatus(404);
 const active=choice(leadFilters,req.query.status);
 const filtered=list.filter(l=>l.status===active);
 const selected=filtered.find(l=>l.id===req.query.id)||filtered[0];
 const listPanel=rows(filtered,l=>`<a class="admin-request"${l.id===selected?.id?' aria-current="true"':''} href="${esc(query('/admin/solicitacoes',{status:active,id:l.id}))}">${detail(l.support?l.data.subject:l.data.company,(l.support?l.data.company+' · ':'')+localDate(l.created.slice(0,10)))}</a>`,'Nenhuma solicitação nesta situação.');
 let body=empty('Selecione uma solicitação para consultar os detalhes.');
 if(selected){
  const d=selected.data;
  const advice=selected.support?supportIntegration(selected,res,active):intakeAiPanel(selected.id);
  const action=active==='done'||itflowQueueOwnsStatus(selected.itflowState)?'':res.locals.form('/admin/solicitacoes/'+encodeURIComponent(selected.id),
   `<button class="button" name="action" value="${active==='pending'?'start':'finish'}">${active==='pending'?'Iniciar atendimento':'Concluir acompanhamento'}</button>`,'');
  body=`<p>${selected.support?'Suporte · '+esc(d.email):esc(d.name)+' · '+esc(d.email)+' '+esc(d.phone)}</p>${selected.support?`<h3>${esc(d.subject)}</h3>`:''}<p class="admin-message">${esc(d.challenge)}</p>${d.source==='chat_comercial'?`<p>Origem: Chat comercial · ${d.human?'Atendimento humano solicitado':'Lead qualificado'}</p>${d.timeframe?`<p>Prazo informado: ${esc(d.timeframe)}</p>`:''}`:''}${d.source==='institucional'?`<p>Origem: Diagnóstico institucional</p><p>Segmento: ${esc(d.segment)}${d.revenueRange?' · Faturamento mensal: '+esc(d.revenueRange):''}</p>`:''}${advice}${action}`;
 }
 const filters=leadFilters.map(([key,label])=>[key,`${label} (${list.filter(l=>l.status===key).length})`]);
 page(res,'Solicitações',tabs('/admin/solicitacoes',filters,active)+
  `<div class="admin-split admin-inbox">${panel('Solicitações',listPanel)}${panel(esc(selected?.data.company||'Detalhes'),body)}</div>`);
}
export function adminDashboard(app){
 app.get('/admin',overview);
 app.get('/admin/empresas',companies);
 app.post(companyLookupPath,companyLookupLimit,lookupCompany);
 app.get(contactsPath,portfolioContacts);
 app.post(contactsPath,savePortfolioContact);
 app.get(birthdaysPath,portfolioBirthdays);
 app.get('/admin/agenda',agenda);
 agendaAbsenceRoutes(app);
 app.get('/admin/financeiro',finances);
 app.get('/admin/solicitacoes',requests);
 app.post('/admin/solicitacoes/:id',async(req,res)=>{
  if(req.params.id.startsWith('suporte:')){
   const id=req.params.id.slice('suporte:'.length);
   if(req.body.action==='itflow-link'){
    const linked=await linkITFlowSupport(id,req.body.ticket);
    return res.locals.go(query('/admin/solicitacoes',{status:linked||choice(leadFilters,req.body.back),id:req.params.id}),
     linked?'Chamado vinculado ao ITFlow.':'Não foi possível confirmar o chamado para esta empresa e referência.');
   }
   const status={start:'handling',finish:'done'}[req.body.action];
   if(!['handling','done'].includes(status))return res.sendStatus(400);
   const changed=updateSupportRequest(id,status);
   return res.locals.go(query('/admin/solicitacoes',{status,id:req.params.id}),changed?'Situação do suporte atualizada.':'A solicitação já foi atualizada ou não está disponível.');
  }
  const allowed=get(`SELECT 1 ${legacyLeadScope} AND l.id=?`,defaultWorkspace,req.user.email,req.params.id);
  if(!allowed)return res.sendStatus(404);
  const id='lead:'+req.params.id;
  if(req.body.action==='start'){
   tx(()=>{
    if(run("UPDATE jobs SET status='handling' WHERE id=? AND kind='lead' AND status='pending'",id).changes)
     recordInboxEvent(req.params.id,req.user.email,'Atendimento iniciado na fila de solicitações.');
   });
   return res.locals.go(query('/admin/solicitacoes',{status:'handling',id:req.params.id}),'Atendimento iniciado.');
  }
  if(req.body.action==='finish'||req.body.action===undefined){
   tx(()=>{
    if(run("UPDATE jobs SET status='done' WHERE id=? AND kind='lead' AND status IN ('pending','handling')",id).changes)
     recordInboxEvent(req.params.id,req.user.email,'Acompanhamento concluído na fila de solicitações.');
   });
   return res.locals.go(query('/admin/solicitacoes',{status:'done',id:req.params.id}),'Acompanhamento concluído.');
  }
  res.sendStatus(400);
 });
}
