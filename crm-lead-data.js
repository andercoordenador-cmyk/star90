import {all,get,run} from './db.js';

export const defaultWorkspace='am-consultoria';
export const salesPipeline='sales';
export const kanbanPath='/admin/crm/kanban';
export function kanbanUrl(params={}){
 const query=new URLSearchParams(Object.entries(params).filter(([,v])=>v!==undefined&&v!==null&&v!==''));
 return kanbanPath+(query.size?'?'+query:'');
}
export function linkLead(id=null){
 run(`INSERT INTO crm_lead_pipeline(workspace_id,lead_id,pipeline_id,stage_id,stage_since)
  SELECT w.id,l.id,?,(SELECT s.id FROM crm_pipeline_stages s WHERE s.workspace_id=w.id AND s.pipeline_id=?
   AND s.kind='open' AND s.archived_at IS NULL ORDER BY s.position LIMIT 1),l.created
  FROM leads l JOIN crm_workspaces w ON w.id=?
  WHERE (? IS NULL OR l.id=?) AND NOT EXISTS (SELECT 1 FROM crm_lead_pipeline c WHERE c.lead_id=l.id)
   AND EXISTS (SELECT 1 FROM crm_pipeline_stages s WHERE s.workspace_id=w.id AND s.pipeline_id=? AND s.kind='open' AND s.archived_at IS NULL)
  ON CONFLICT(lead_id) DO NOTHING`,salesPipeline,salesPipeline,defaultWorkspace,id,id,salesPipeline);
}
export const manager=role=>role==='owner'||role==='admin';
export const canWrite=(member,lead)=>manager(member.role)||(member.role==='sales'&&lead.owner_email===member.email);
export const sources={campanha:'Campanha de marketing',manual:'Cadastro manual',site:'Formulário do site',institucional:'Diagnóstico institucional',chat_comercial:'Chat comercial',indicacao:'Indicação',outro:'Outra origem',whatsapp:'WhatsApp',openwa:'WhatsApp via OpenWA',instagram:'Instagram'};
export const normalizeSearch=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
export function matchesLead(lead,search){
 if(!search)return true;
 const {name,company,email,phone}=lead.data;
 const amount=search.replace(/\D/g,'');
 return normalizeSearch([name,company,email].filter(Boolean).join(' ')).includes(search)||
  (amount&&/^[0-9+(). -]+$/.test(search)&&[phone,lead.whatsapp].some(number=>String(number??'').replace(/\D/g,'').includes(amount)));
}
export const fields={owner_email:'Responsável',next_action:'Próxima ação',follow_up_on:'Prazo da próxima ação',interest:'Produto ou serviço',estimated_cents:'Valor estimado'};
const sourceName=source=>Object.hasOwn(sources,source)?sources[source]:source||sources.outro;
const leadQuery=`SELECT c.*,l.created,l.data,s.name AS stage_name,s.kind AS stage_kind,
 COALESCE(m.active,0) AS owner_active FROM crm_lead_pipeline c JOIN leads l ON l.id=c.lead_id
 JOIN crm_pipeline_stages s ON s.workspace_id=c.workspace_id AND s.pipeline_id=c.pipeline_id AND s.id=c.stage_id
 LEFT JOIN crm_memberships m ON m.workspace_id=c.workspace_id AND m.user_email=c.owner_email`;
function decode(row){
 if(!row)return null;
 const data=JSON.parse(row.data);
 const source=data.source||'site';
 if(source==='chat_comercial'&&data.company==='Contato pelo chat')data.company='';
 return {...row,data,source,sourceName:sourceName(source)};
}
export const leadsFor=(workspace,pipeline)=>all(leadQuery+' WHERE c.workspace_id=? AND c.pipeline_id=? ORDER BY l.created DESC,l.id',workspace,pipeline).map(decode);
export const leadFor=(workspace,id)=>decode(get(leadQuery+' WHERE c.workspace_id=? AND c.lead_id=?',workspace,id));
export function leadForMutation(workspace,id,email){
 const row=get(`SELECT lead.*,actor.role AS actor_role FROM (${leadQuery} WHERE c.workspace_id=? AND c.lead_id=?) lead
  JOIN crm_pipelines p ON p.workspace_id=lead.workspace_id AND p.id=lead.pipeline_id AND p.archived_at IS NULL
  JOIN crm_workspaces w ON w.id=lead.workspace_id
  LEFT JOIN crm_memberships actor ON actor.workspace_id=lead.workspace_id AND actor.user_email=? AND actor.active=1 AND w.active=1`,workspace,id,email);
 return decode(row);
}
export const leadHistory=(workspace,id)=>all(`SELECT kind,actor_email,occurred_at,data FROM crm_lead_events
 WHERE workspace_id=? AND lead_id=? ORDER BY id DESC LIMIT 100`,workspace,id)
 .map(row=>({...row,data:JSON.parse(row.data)}));
export const recordLeadEvent=(workspace,lead,actor,kind,data)=>run(`INSERT INTO crm_lead_events
 (workspace_id,lead_id,actor_email,kind,data) VALUES (?,?,?,?,?)`,workspace,lead,actor,kind,JSON.stringify(data));
export function recordInboxEvent(id,actor,message){
 const lead=leadFor(defaultWorkspace,id);
 if(lead)recordLeadEvent(defaultWorkspace,id,actor,'inbox',{note:message});
}
export const hours=ms=>Math.floor(Math.max(0,ms)/3600000);
export const instant=value=>value?Date.parse(value.includes('T')?value:value.replace(' ','T')+'Z'):NaN;
export const localDay=(stamp,timezone)=>new Intl.DateTimeFormat('sv-SE',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(stamp);
export function priorities(lead,limits,day,now){
 if(lead.stage_kind!=='open')return {};
 const age=hours(now-instant(lead.created));
 const proposalAge=hours(now-instant(lead.proposal_at));
 const idleAge=hours(now-Math.max(...[lead.last_contact_at,lead.stage_since,lead.created].filter(Boolean).map(instant)));
 return {
  first:!lead.last_contact_at&&age>=limits.first_hours?`Aguardando primeiro contato há ${age} horas`:'',
  overdue:lead.follow_up_on&&lead.follow_up_on<day?'Follow-up vencido desde '+lead.follow_up_on.split('-').reverse().join('/'):'',
  proposal:lead.stage_id===limits.proposal_stage&&lead.proposal_at&&
   (!lead.proposal_replied_at||instant(lead.proposal_replied_at)<instant(lead.proposal_at))&&proposalAge>=limits.proposal_hours?
   `Proposta sem retorno há ${proposalAge} horas`:'',
  idle:idleAge>=limits.idle_hours?`Sem contato ou mudança de etapa há ${idleAge} horas`:''
 };
}

export const alertKeys=['first','overdue','idle','proposal','return-today'];
export const supportsAlert=(l,key,day)=>key==='return-today'?l.stage_kind==='open'&&l.follow_up_on===day&&Boolean(l.proposal_at):Boolean(l.reasons[key]);
