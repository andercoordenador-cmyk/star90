import {all} from './db.js';
import {snapshot} from './crm-kanban.js';
import {defaultWorkspace,instant,kanbanUrl,localDay,manager,normalizeSearch} from './crm-lead-data.js';
import {localDate} from './method.js';
import {companyStatus,currency,esc} from './view.js';

const name=lead=>lead.data.name||lead.data.company||'Lead';
const link=(url,label,style='')=>`<a class="${style}" href="${esc(url)}">${esc(label)}</a>`;
const empty=message=>`<p class="crm-dash-empty">${esc(message)}</p>`;
const panel=(title,body,action='')=>`<section class="crm-dash-panel"><header><h2>${esc(title)}</h2>${action}</header>${body}</section>`;
const items=(rows,render,message)=>rows.length?`<ul class="crm-dash-list">${rows.map(row=>`<li>${render(row)}</li>`).join('')}</ul>`:empty(message);
const roleLabels={owner:'Proprietário',admin:'Administrador',sales:'Vendedor',reader:'Leitura'};
const metricIcons=[
 '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2m2-7a4 4 0 0 1 4 4v3"/>',
 '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
 '<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/>',
 '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="m12 12 8-8"/>',
 '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 4 14 4 14 0V6M5 12v5c0 4 14 4 14 0v-5"/>'
];
const metricIcon=index=>`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${metricIcons[index]}</svg>`;
const cents=(leads,field)=>leads.reduce((sum,lead)=>sum+(lead[field]||0),0);

export function renderCrmDashboard(req,res,companies,memberships,workspaceUrl){
 const {workspace,pipeline,available,filters,day,stages,allLeads:leads,filtered}=snapshot(req,{includeSellers:false});
 const month=day.slice(0,7);
 const base={workspace:workspace.id,pipeline:pipeline?.id};
 const boardUrl=kanbanUrl(base);
 const leadUrl=lead=>kanbanUrl({...base,lead:lead.lead_id});
 const inbox='/admin/crm/sdr?'+new URLSearchParams({workspace:workspace.id});
 const previousMonth=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5))-2,1)).toISOString().slice(0,7);
 const closedIn=(period,kind)=>leads.filter(lead=>lead.stage_kind===kind&&lead.closed_on?.startsWith(period));
 const won=closedIn(month,'won');
 const lost=closedIn(month,'lost');
 const priorWon=closedIn(previousMonth,'won');
 const priorLost=closedIn(previousMonth,'lost');
 const rate=(wins,losses)=>wins.length+losses.length?wins.length/(wins.length+losses.length):null;
 const percent=new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:1});
 const conversion=rate(won,lost);
 const previousConversion=rate(priorWon,priorLost);
 const inMonth=(value,period)=>{
  const stamp=instant(value);
  return Number.isFinite(stamp)&&localDay(stamp,workspace.timezone).startsWith(period);
 };
 const countIn=(field,period)=>leads.filter(lead=>inMonth(lead[field],period)).length;
 const change=(current,previous,points=false)=>{
  if(current==null||previous==null||(!points&&previous===0))return '';
  const delta=current-previous;
  const label=points?new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1}).format(delta*100)+' p.p.':percent.format(delta/previous);
  return `<small class="crm-dash-change" data-direction="${delta>0?'up':delta<0?'down':'flat'}">${delta>0?'+':''}${esc(label)} vs. mês anterior</small>`;
 };
 const gains=new Map();
 for(const lead of leads){
  if(lead.stage_kind==='won'&&lead.closed_on){
   const key=lead.closed_on.slice(0,7);
   gains.set(key,(gains.get(key)||0)+(lead.final_cents||0));
  }
 }
 const series=Array.from({length:6},(_,i)=>{
  const monthDate=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5))-6+i,1));
  return [monthDate.toISOString().slice(0,7),new Intl.DateTimeFormat('pt-BR',{month:'short',timeZone:'UTC'}).format(monthDate)];
 });
 const ceiling=Math.max(1,...series.map(([key])=>gains.get(key)||0));
 const performance=panel('Valor ganho em seis meses',`<ul class="crm-dash-performance">${series.map(([key,label])=>{
  const value=gains.get(key)||0;
  return `<li><span>${esc(label)}</span><meter min="0" max="${ceiling}" value="${value}" aria-label="${esc(label)}"></meter><strong>${esc(currency(value))}</strong></li>`;
 }).join('')}</ul>`);
 const pending=leads.filter(lead=>lead.stage_kind==='open'&&lead.follow_up_on)
  .sort((a,b)=>a.follow_up_on.localeCompare(b.follow_up_on));
 const agendaAllowed=!req.user.crmScoped&&workspace.id===defaultWorkspace&&manager(workspace.role);
 const meetings=agendaAllowed?all(`SELECT c.id,c.name,json_extract(r.data,'$.start') AS start
  FROM crm_companies c JOIN records r ON r.project=c.project_id AND r.kind='videoCall' AND r.key='main'
  WHERE c.workspace_id=? AND substr(json_extract(r.data,'$.start'),1,10)=?
  ORDER BY start,c.id`,workspace.id,day):[];
 const groq=workspace.id===defaultWorkspace&&Boolean(process.env.GROQ_PUBLIC_API_KEY?.trim());
 const nav=memberships.length>1?`<form class="crm-workspace-select" action="/admin/crm">
  <label>Workspace<select name="workspace">${memberships.map(w=>`<option value="${esc(w.id)}"${w.id===workspace.id?' selected':''}>${esc(w.name)}</option>`).join('')}</select></label>
  <button class="button">Trocar</button></form>`:'';
 const tasks=all(`SELECT t.company_id,t.title,t.due_at FROM crm_tasks t
  WHERE t.workspace_id=? AND t.status IN ('pending','in_progress') AND (?=1 OR t.assignee_email=?)
  ORDER BY t.due_at IS NULL,t.due_at,t.id LIMIT 5`,workspace.id,manager(workspace.role)?1:0,req.user.email);
 const leadCount=countIn('created',month),proposalCount=countIn('proposal_at',month),wonValue=cents(won,'final_cents');
 const metrics=[
  ['Leads do mês',leadCount,'Entradas no funil',0,change(leadCount,countIn('created',previousMonth))],
  ...(agendaAllowed?[['Reuniões de hoje',meetings.length,'Agendadas na consultoria',1]]:[]),
  ['Propostas enviadas',proposalCount,'Registradas neste mês',2,change(proposalCount,countIn('proposal_at',previousMonth))],
  ['Conversão',conversion==null?'—':percent.format(conversion),'Ganhos sobre negócios encerrados',3,change(conversion,previousConversion,true)],
  ['Valor ganho',currency(wonValue),'Negócios ganhos neste mês',4,change(wonValue,cents(priorWon,'final_cents'))]
 ].map(([label,value,note,icon,comparison])=>`<div class="crm-dash-metric"><i>${metricIcon(icon)}</i><div><span>${esc(label)}</span><strong>${esc(value)}</strong>${comparison||`<small>${esc(note)}</small>`}</div></div>`).join('');
 const lanes=stages.map((stage,index)=>{
  const rows=filtered.filter(lead=>lead.stage_id===stage.id);
  return `<section class="crm-dash-lane" data-stage-tone="${index%6}"><h3>${esc(stage.name)} <span>${rows.length}</span></h3>
   ${items(rows.slice(0,3),lead=>`${link(leadUrl(lead),name(lead))}<span>${esc(lead.data.company||lead.sourceName)}</span>
    <strong>${esc((stage.kind==='won'?lead.final_cents:lead.estimated_cents)==null?'Valor a definir':currency(stage.kind==='won'?lead.final_cents:lead.estimated_cents))}</strong>`,'Sem leads')}
   ${rows.length>3?link(kanbanUrl({...base,etapa:stage.id}),`Ver os ${rows.length} leads`,'crm-dash-link'):''}</section>`;
 }).join('');
 const controls=pipeline?`<form class="crm-dash-filter" action="/admin/crm"><input type="hidden" name="workspace" value="${esc(workspace.id)}">
  <label>Funil<select name="pipeline">${available.map(p=>`<option value="${esc(p.id)}"${p.id===pipeline.id?' selected':''}>${esc(p.name)}</option>`).join('')}</select></label>
  <label>Buscar lead<input type="search" name="busca" maxlength="120" value="${esc(filters.busca)}"></label>
  <button class="button">Aplicar</button></form>`:'';
 const timeline=items(leads.slice(0,5),lead=>`${link(leadUrl(lead),name(lead))}<span>Entrada no CRM · ${esc(lead.stage_name)}</span>`,'Nenhuma entrada neste funil.');
 const followups=items(pending.slice(0,5),lead=>`${link(leadUrl(lead),name(lead))}<span>${esc(localDate(lead.follow_up_on))} · ${esc(lead.next_action||'Follow-up')}</span>`,'Nenhum follow-up com prazo registrado.');
 const search=normalizeSearch(filters.busca);
 const companyList=items(companies.filter(company=>normalizeSearch(company.name).includes(search)),company=>`${link(workspaceUrl(workspace.id,company.id),company.name)}${companyStatus(company.inactive)}`,'Nenhuma empresa neste workspace.');
 const taskList=items(tasks,task=>`${link(workspaceUrl(workspace.id,task.company_id),task.title)}${task.due_at?`<span>${esc(localDate(task.due_at.slice(0,10)))}</span>`:''}`,'Nenhuma tarefa pendente.');
 const agenda=agendaAllowed?panel('Agenda de hoje',items(meetings,meeting=>`${link('/admin/agenda',meeting.name)}<time>${esc(meeting.start.slice(11,16))}</time>`,'Nenhuma reunião agendada para hoje.'),link('/admin/agenda','Abrir agenda','crm-dash-link')):'';
 const visible=new Map(leads.map(lead=>[lead.lead_id,lead]));
 const triaged=workspace.id===defaultWorkspace&&pipeline?all(`SELECT p.lead_id FROM crm_lead_pipeline p
  JOIN jobs j ON j.id='lead-ai:'||p.lead_id AND j.kind='leadAi' AND j.status='done'
  WHERE p.workspace_id=? AND p.pipeline_id=? ORDER BY j.rowid DESC`,workspace.id,pipeline.id)
  .map(({lead_id})=>visible.get(lead_id)).filter(Boolean).slice(0,4):[];
 const automation=panel('Triagem com IA',`<p>${groq?'Groq configurada para solicitações do site.':'Triagem automática indisponível neste workspace.'}</p>`+
  items(triaged,lead=>`${link(leadUrl(lead),name(lead))}<span>Resumo e rascunho disponíveis</span>`,'Nenhuma triagem concluída neste funil.'),link(inbox,'Abrir caixa SDR','crm-dash-link'));
 res.locals.page('CRM comercial',`<section class="admin-content crm-dash"><div class="wrap">
  <div class="crm-dash-heading"><div><h1>CRM comercial</h1><p>Funil e produtividade · ${esc(workspace.name)}</p></div><div class="crm-dash-actions">${link(inbox,'Caixa de entrada SDR','crm-dash-link')}${pipeline&&(manager(workspace.role)||workspace.role==='sales')?link(kanbanUrl({...base,novo:'1'}),'Novo lead','button'):''}</div></div>
  ${nav}<div class="crm-dash-metrics">${metrics}</div>
  <div class="crm-dash-main"><div>${panel('Funil comercial',controls+(lanes?`<div class="crm-dash-board" tabindex="0" role="region" aria-label="Etapas do funil">${lanes}</div>`:empty('Nenhum pipeline ativo neste workspace.')),pipeline?link(boardUrl,'Abrir Kanban comercial','crm-dash-link'):'')}
  <div class="crm-dash-bottom">${performance}<div id="crm-inteligencia">${automation}</div>${panel('Entradas recentes',timeline)}</div></div>
  <aside>${agenda}<div id="crm-tarefas">${panel('Tarefas pendentes',taskList)}</div><div id="crm-followups">${panel('Próximos follow-ups',followups)}</div><div id="crm-empresas">${panel('Empresas',companyList)}</div></aside></div>
 </div></section>`,{themeScope:'crm-dashboard',crmDashboard:{
   id:workspace.id,pipeline:pipeline?.id,search:filters.busca,role:roleLabels[workspace.role]||workspace.role,agenda:agendaAllowed
  }});
}
