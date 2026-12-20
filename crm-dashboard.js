import {all} from './db.js';
import {snapshot} from './crm-kanban.js';
import {defaultWorkspace,instant,kanbanUrl,localDay,manager} from './crm-lead-data.js';
import {localDate} from './method.js';
import {companyStatus,currency,esc} from './view.js';

const name=lead=>lead.data.name||lead.data.company||'Lead';
const link=(url,label,style='')=>`<a class="${style}" href="${esc(url)}">${esc(label)}</a>`;
const empty=message=>`<p class="crm-dash-empty">${esc(message)}</p>`;
const panel=(title,body,action='')=>`<section class="crm-dash-panel"><header><h2>${esc(title)}</h2>${action}</header>${body}</section>`;
const items=(rows,render,message)=>rows.length?`<ul class="crm-dash-list">${rows.map(row=>`<li>${render(row)}</li>`).join('')}</ul>`:empty(message);
const cents=(leads,field)=>leads.reduce((sum,lead)=>sum+(lead[field]||0),0);

export function renderCrmDashboard(req,res,companies,memberships,workspaceUrl){
 const {workspace,pipeline,available,filters,day,stages,allLeads:leads,filtered}=snapshot(req,{includeSellers:false});
 const month=day.slice(0,7);
 const base={workspace:workspace.id,pipeline:pipeline?.id};
 const boardUrl=kanbanUrl(base);
 const leadUrl=lead=>kanbanUrl({...base,lead:lead.lead_id});
 const inbox='/admin/crm/sdr?'+new URLSearchParams({workspace:workspace.id});
 const won=leads.filter(lead=>lead.stage_kind==='won'&&lead.closed_on?.startsWith(month));
 const lost=leads.filter(lead=>lead.stage_kind==='lost'&&lead.closed_on?.startsWith(month));
 const conversion=won.length+lost.length?new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:1}).format(won.length/(won.length+lost.length)):'—';
 const inMonth=value=>{
  const stamp=instant(value);
  return Number.isFinite(stamp)&&localDay(stamp,workspace.timezone).startsWith(month);
 };
 const monthLeads=leads.filter(lead=>inMonth(lead.created));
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
 const nav=memberships.length>1?`<nav class="admin-tabs" aria-label="Workspaces do CRM">${memberships.map(w=>
  `<a href="${esc(workspaceUrl(w.id))}"${w.id===workspace.id?' aria-current="page"':''}>${esc(w.name)}</a>`).join('')}</nav>`:'';
 const metrics=[
  ['Leads do mês',monthLeads.length,'Entradas no funil'],
  ...(agendaAllowed?[['Reuniões de hoje',meetings.length,'Agendadas na consultoria']]:[]),
  ['Propostas enviadas',leads.filter(lead=>inMonth(lead.proposal_at)).length,'Registradas neste mês'],
  ['Conversão',conversion,'Ganhos sobre negócios encerrados'],
  ['Valor ganho',currency(cents(won,'final_cents')),'Negócios ganhos neste mês']
 ].map(([label,value,note])=>`<div class="crm-dash-metric"><span>${esc(label)}</span><strong>${esc(value)}</strong><small>${esc(note)}</small></div>`).join('');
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
 const companyList=items(companies,company=>`${link(workspaceUrl(workspace.id,company.id),company.name)}${companyStatus(company.inactive)}`,'Nenhuma empresa neste workspace.');
 const agenda=agendaAllowed?panel('Agenda de hoje',items(meetings,meeting=>`${link('/admin/agenda',meeting.name)}<time>${esc(meeting.start.slice(11,16))}</time>`,'Nenhuma reunião agendada para hoje.'),link('/admin/agenda','Abrir agenda','crm-dash-link')):'';
 const visible=new Map(leads.map(lead=>[lead.lead_id,lead]));
 const triaged=workspace.id===defaultWorkspace&&pipeline?all(`SELECT p.lead_id FROM crm_lead_pipeline p
  JOIN jobs j ON j.id='lead-ai:'||p.lead_id AND j.kind='leadAi' AND j.status='done'
  WHERE p.workspace_id=? AND p.pipeline_id=? ORDER BY j.rowid DESC`,workspace.id,pipeline.id)
  .map(({lead_id})=>visible.get(lead_id)).filter(Boolean).slice(0,4):[];
 const automation=panel('Triagem com IA',`<p>${groq?'Groq configurada para solicitações do site.':'Triagem automática indisponível neste workspace.'}</p>`+
  items(triaged,lead=>`${link(leadUrl(lead),name(lead))}<span>Resumo e rascunho disponíveis</span>`,'Nenhuma triagem concluída neste funil.'),link(inbox,'Abrir caixa SDR','crm-dash-link'));
 res.locals.page('CRM comercial',`<link rel="stylesheet" href="/crm-dashboard.css?v=1"><section class="admin-content crm-dash"><div class="wrap">
  <div class="crm-dash-heading"><div><p>${esc(workspace.name)}</p><h1>CRM comercial</h1></div><div class="crm-dash-actions">${link(inbox,'Inside Sales IA · Caixa de entrada SDR','crm-dash-link')}${pipeline&&(manager(workspace.role)||workspace.role==='sales')?link(kanbanUrl({...base,novo:'1'}),'Novo lead','button'):''}</div></div>
  ${nav}<div class="crm-dash-metrics">${metrics}</div>
  <div class="crm-dash-main"><div>${panel('Funil comercial',controls+(lanes?`<div class="crm-dash-board" tabindex="0" role="region" aria-label="Etapas do funil">${lanes}</div>`:empty('Nenhum pipeline ativo neste workspace.')),pipeline?link(boardUrl,'Abrir Kanban comercial','crm-dash-link'):'')}
  <div class="crm-dash-bottom">${performance}${automation}</div></div>
  <aside>${agenda}${panel('Follow-ups e pendências',followups)}${panel('Entradas recentes',timeline)}${panel('Empresas',companyList)}</aside></div>
 </div></section>`);
}
