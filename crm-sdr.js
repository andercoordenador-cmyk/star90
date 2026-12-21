import {trigger,overdueRules} from './inside-automation.js';
import {agentFor} from './crm-sdr-ai.js';
import {evaluate,businessDue,thirdDue} from './inside-sales.js';
import {randomUUID} from 'node:crypto';
import {all,get,run,tx} from './db.js';
import {leadFor,localDay,manager,recordLeadEvent} from './crm-lead-data.js';
import {moveLead} from './crm-kanban.js';
import {analyzeMessage,humanRequested,stopRequested,normalizeSdr,negotiationRequested} from './crm-sdr-ai.js';
import {approvedTemplate,sendChannelMessage} from './crm-sdr-meta.js';
import {readSdrSettings,inBusinessHours,sdrStages} from './crm-sdr-settings.js';

const systemActor='SDR STAR 90';
const hour=3600000;
const firstOpen=stages=>stages.find(stage=>stage.kind==='open');
export function usage(workspace,metric,units=1,stamp=Date.now()){
 if(!Number.isSafeInteger(units)||units<1)return;
 run(`INSERT INTO crm_sdr_usage VALUES (?,?,?,?) ON CONFLICT (workspace_id,day,metric)
  DO UPDATE SET units=units+excluded.units`,workspace,new Date(stamp).toISOString().slice(0,10),metric,units);
}
export function leadSdrState(workspace,lead){
 return get('SELECT * FROM crm_sdr_state WHERE workspace_id=? AND lead_id=?',workspace,lead);
}
export function sdrTasks(workspace,lead){
 return all(`SELECT id,dedup_key,title,due_at,completed_at FROM crm_sdr_tasks WHERE workspace_id=? AND lead_id=?
  ORDER BY completed_at IS NOT NULL,due_at DESC,id DESC LIMIT 30`,workspace,lead);
}
export function sdrMessages(workspace,lead){
 return all(`SELECT m.id,m.direction,m.body,m.kind,m.occurred_at,m.actor,m.status,c.platform FROM crm_sdr_messages m
  JOIN crm_sdr_channels c ON c.workspace_id=m.workspace_id AND c.id=m.channel_id
  WHERE m.workspace_id=? AND m.lead_id=? ORDER BY m.id DESC LIMIT 80`,workspace,lead);
}
export function sdrAnswers(workspace,lead){
 return all('SELECT field,value,message_id FROM crm_sdr_answers WHERE workspace_id=? AND lead_id=? ORDER BY field',workspace,lead);
}
const createTask=(workspace,lead,key,title,due)=>run(`INSERT INTO crm_sdr_tasks
 (workspace_id,lead_id,dedup_key,title,due_at) VALUES (?,?,?,?,?) ON CONFLICT(workspace_id,lead_id,dedup_key) DO NOTHING`,workspace,lead,key,title,due);
const sdrOwned=(workspace,owner)=>owner&&get(`SELECT 1 FROM crm_memberships m JOIN users u ON u.email=m.user_email
 WHERE m.workspace_id=? AND m.user_email=? AND m.active=1 AND m.role IN ('owner','admin','sales') AND u.project IS NULL`,workspace,owner)?owner:null;
function assignOwner(workspace,settings){
 if(settings.inside?.enabled&&settings.inside.distribution==='balanced'){
  const seller=get(`SELECT m.user_email FROM crm_memberships m JOIN users u ON u.email=m.user_email
   LEFT JOIN crm_lead_pipeline p ON p.workspace_id=m.workspace_id AND p.owner_email=m.user_email AND p.pipeline_id=? AND p.closed_on IS NULL
   WHERE m.workspace_id=? AND m.active=1 AND m.role='sales' AND u.project IS NULL
   GROUP BY m.user_email ORDER BY COUNT(p.lead_id),m.user_email LIMIT 1`,settings.pipeline,workspace);
  if(seller)return seller.user_email;
 }
 return sdrOwned(workspace,settings.owner);
}
function ensureFollowUp(lead,key,title,due){
 createTask(lead.workspace_id,lead.lead_id,key,title,due);
 const timezone=get('SELECT timezone FROM crm_workspaces WHERE id=?',lead.workspace_id).timezone;
 run(`UPDATE crm_lead_pipeline SET next_action=COALESCE(next_action,?),follow_up_on=COALESCE(follow_up_on,?),version=version+1
  WHERE workspace_id=? AND lead_id=? AND (next_action IS NULL OR follow_up_on IS NULL)`,title,localDay(due,timezone),lead.workspace_id,lead.lead_id);
}
function cancelCalls(workspace,id){
 run("UPDATE crm_sdr_tasks SET completed_at=?,title=title||' · Cancelada' WHERE workspace_id=? AND lead_id=? AND completed_at IS NULL AND dedup_key LIKE 'call:%'",Date.now(),workspace,id);
}
function scheduleCall(lead,cycle,n,due){
 const autoVideo=readSdrSettings(lead.workspace_id)?.inside?.video;
 const title='Ligação '+n+'/3'+(n===3?' · Última tentativa':autoVideo?' · Sem resposta, verificar envio automático do vídeo':' · Sem resposta, enviar vídeo curto no WhatsApp');
 createTask(lead.workspace_id,lead.lead_id,'call:'+cycle+':'+n,title,due);
}
function handoff(lead,messageId,why,actor=systemActor,cycle=false){
 const workspace=lead.workspace_id,id=lead.lead_id;
 const humanSummary=why.slice(0,1500);
 run("UPDATE crm_sdr_state SET mode='human',summary=? WHERE workspace_id=? AND lead_id=?",humanSummary,workspace,id);
 const settings=readSdrSettings(workspace);
 if(settings?.inside?.enabled){
  const tz=get('SELECT timezone FROM crm_workspaces WHERE id=?',workspace).timezone;
  const due=businessDue(settings,tz,Date.now());
  run("UPDATE crm_sdr_tasks SET completed_at=?,title='Revisão substituída pela transferência' WHERE workspace_id=? AND lead_id=? AND dedup_key='opening' AND completed_at IS NULL",Date.now(),workspace,id);
  const replied=cycle&&get("SELECT 1 FROM crm_sdr_messages WHERE workspace_id=? AND lead_id=? AND direction='in' AND id>? LIMIT 1",workspace,id,messageId);
  if(cycle&&due&&!replied)scheduleCall(lead,messageId,1,due);
  else ensureFollowUp(lead,'handoff:'+messageId,'Assumir e revisar atendimento',due||Date.now());
 }else ensureFollowUp(lead,'handoff:'+messageId,'Assumir e revisar atendimento',Date.now());
 recordLeadEvent(workspace,id,actor,'inbox',{note:humanSummary,evidence:messageId||null});
}
function blockIdentity(workspace,id,stamp){
 const related=all(`WITH RECURSIVE connected(id) AS (
  SELECT ? UNION SELECT CASE WHEN l.lead_a=c.id THEN l.lead_b ELSE l.lead_a END
  FROM connected c JOIN crm_sdr_identity_links l ON l.workspace_id=? AND (l.lead_a=c.id OR l.lead_b=c.id))
  SELECT id FROM connected`,id,workspace);
 for(const {id:lead} of related){
  const changed=run(`UPDATE crm_sdr_state SET opted_out_at=?,mode='human',summary='Cliente pediu para interromper o contato.'
   WHERE workspace_id=? AND lead_id=? AND opted_out_at IS NULL`,stamp,workspace,lead);
  if(!changed.changes)continue;
  cancelCalls(workspace,lead);
  run("UPDATE crm_sdr_tasks SET completed_at=?,title='Cancelada por solicitação do cliente' WHERE workspace_id=? AND lead_id=? AND completed_at IS NULL",Date.now(),workspace,lead);
  run('UPDATE crm_sdr_contacts SET template_consent_at=NULL WHERE workspace_id=? AND lead_id=?',workspace,lead);
  run('UPDATE crm_lead_pipeline SET version=version+1 WHERE workspace_id=? AND lead_id=?',workspace,lead);
 }
}
export function ingestSdrMessage(channel,event){
 return tx(()=>{
  const workspace=channel.workspace_id;
  const live=get(`SELECT c.id FROM crm_sdr_channels c JOIN crm_workspaces w ON w.id=c.workspace_id
   WHERE c.workspace_id=? AND c.id=? AND c.enabled=1 AND w.active=1`,workspace,channel.id);
  if(!live||get(`SELECT 1 FROM crm_sdr_messages WHERE channel_id=? AND direction='in' AND provider_id=?`,channel.id,event.id))return false;
  const settings=readSdrSettings(workspace);
  if(!settings)return false;
  let contact=get(`SELECT * FROM crm_sdr_contacts WHERE workspace_id=? AND channel_id=? AND external_id=?`,workspace,channel.id,event.contact);
  const fresh=!contact;
  if(!contact){
   const phone=channel.platform==='whatsapp'?event.contact:channel.platform==='openwa'&&event.contact.endsWith('@c.us')?event.contact.split('@')[0]:null;
   const stages=sdrStages(workspace,settings.pipeline);
   const stage=stages.find(s=>s.id===settings.entry&&s.kind==='open')||firstOpen(stages);
   if(!stage)return false;
   const lead=randomUUID();
   run('INSERT INTO leads (id,data,created) VALUES (?,?,?)',lead,JSON.stringify({
    name:event.name||(channel.platform==='instagram'?'Contato do Instagram':'Contato do WhatsApp'),
    source:channel.platform,phone:phone||''
   }),new Date(event.at).toISOString());
   run(`INSERT INTO crm_lead_pipeline (workspace_id,lead_id,pipeline_id,stage_id,stage_since,owner_email,whatsapp)
    VALUES (?,?,?,?,?,?,?)`,workspace,lead,settings.pipeline,stage.id,new Date(event.at).toISOString(),assignOwner(workspace,settings),
    phone);
   run('INSERT INTO crm_sdr_state (workspace_id,lead_id) VALUES (?,?)',workspace,lead);
   run('INSERT INTO crm_sdr_contacts (workspace_id,channel_id,external_id,lead_id) VALUES (?,?,?,?)',workspace,channel.id,event.contact,lead);
   contact={lead_id:lead};
  }
  run(`UPDATE crm_sdr_contacts SET last_inbound_at=MAX(last_inbound_at,?) WHERE workspace_id=? AND channel_id=? AND external_id=?`,
   event.at,workspace,channel.id,event.contact);
  const message=get(`INSERT INTO crm_sdr_messages(workspace_id,channel_id,contact_id,lead_id,provider_id,direction,body,kind,occurred_at)
   VALUES (?,?,?,?,?,'in',?,?,?) RETURNING id`,workspace,channel.id,event.contact,contact.lead_id,event.id,event.text,event.textual?'text':'other',event.at);
  const lead=leadFor(workspace,contact.lead_id);
  const state=leadSdrState(workspace,contact.lead_id);
  usage(workspace,'messages_received');
  if(event.at>=(contact.last_inbound_at||0))cancelCalls(workspace,lead.lead_id);
  if(event.at>=(contact.last_inbound_at||0)&&!state.opted_out_at&&!(event.textual&&stopRequested(event.text))){
   run("UPDATE crm_sdr_tasks SET completed_at=?,title=title||' · Cancelada' WHERE workspace_id=? AND lead_id=? AND dedup_key LIKE 'rule:silent:%' AND completed_at IS NULL",Date.now(),workspace,lead.lead_id);
   if(fresh)trigger(workspace,lead.lead_id,'lead',message.id,event.at,channel.platform);
   trigger(workspace,lead.lead_id,'message',message.id,event.at,channel.platform);
  }
  if(event.textual&&stopRequested(event.text)){
   blockIdentity(workspace,lead.lead_id,event.at);
   recordLeadEvent(workspace,lead.lead_id,systemActor,'inbox',{note:'Pedido de interrupção recebido.',evidence:message.id});
  }else if(event.at>=(contact.last_inbound_at||0)&&lead.stage_kind==='open'&&settings.auto&&state.mode==='sdr'&&!state.opted_out_at){
   run('INSERT INTO crm_sdr_queue (message_id,workspace_id,lead_id,version) VALUES (?,?,?,?)',message.id,workspace,lead.lead_id,lead.version);
  }
  return true;
 });
}
const selectQueue=`SELECT q.message_id,q.workspace_id,q.lead_id,q.version,q.state,m.body,m.kind,m.occurred_at,c.id AS channel_id,c.mode,
 c.external_id,c.platform,c.secret,c.enabled,w.timezone,k.external_id AS recipient,k.last_inbound_at,
 s.first_reply_at,s.mode AS lead_mode,s.opted_out_at
 FROM crm_sdr_queue q
 JOIN crm_sdr_messages m ON m.workspace_id=q.workspace_id AND m.id=q.message_id
 JOIN crm_sdr_channels c ON c.workspace_id=m.workspace_id AND c.id=m.channel_id
 JOIN crm_sdr_contacts k ON k.workspace_id=m.workspace_id AND k.channel_id=m.channel_id AND k.external_id=m.contact_id
 JOIN crm_sdr_state s ON s.workspace_id=q.workspace_id AND s.lead_id=q.lead_id
 JOIN crm_workspaces w ON w.id=q.workspace_id AND w.active=1`;
function eligible(item,lead,settings,now){
 return lead&&lead.version===item.version&&lead.stage_kind==='open'&&settings?.auto&&item.enabled&&item.lead_mode==='sdr'&&
  !item.opted_out_at&&lead.pipeline_id===settings.pipeline&&now-item.last_inbound_at<24*hour&&(settings.inside?.enabled||inBusinessHours(settings,item.timezone,now));
}
const queueState=(id,state)=>run('UPDATE crm_sdr_queue SET state=? WHERE message_id=?',state,id);
function advance(lead,settings,event,evidence,actor=systemActor,body={},trusted=false){
 const target=(trusted?settings.trusted:settings.rules)[event];
 const stages=sdrStages(lead.workspace_id,lead.pipeline_id);
 const current=stages.find(stage=>stage.id===lead.stage_id),destination=stages.find(stage=>stage.id===target);
 if(!destination||!current||destination.kind==='open'&&destination.position<=current.position)return null;
 const neededKind=event==='won'?'won':event==='lost'?'lost':'open';
 if(destination.kind!==neededKind||lead.stage_kind!=='open')return null;
 const result=moveLead({body:{...body,stage:target}},lead,{email:actor,role:trusted?'owner':'automation'},
  {origin:trusted?'crm':'sdr',event,evidence});
 if(!result.error){
  const field=event==='qualified'&&!(settings.inside?.enabled&&settings.inside.mqlOnWin)?'qualified_at':event==='meeting'?'booked_at':null;
  if(event==='qualified'&&field)trigger(lead.workspace_id,lead.lead_id,'qualified',evidence.messageId);
  if(field)run(`UPDATE crm_sdr_state SET ${field}=COALESCE(${field},?) WHERE workspace_id=? AND lead_id=?`,Date.now(),lead.workspace_id,lead.lead_id);
 }
 return result;
}
export function recordTrustedSdrEvent(workspace,leadId,actor,body,version){
 return tx(()=>{
  const lead=leadFor(workspace,leadId),settings=readSdrSettings(workspace);
  if(!lead||!settings||lead.pipeline_id!==settings.pipeline||!leadSdrState(workspace,leadId))return 'Lead não encontrado.';
  if(!authorizedLead(workspace,leadId,actor))return 'Sem permissão.';
  if(String(lead.version)!==version)return 'O lead mudou. Reabra a ficha.';
  const {event,note,appointment}=body;
  const label=typeof note==='string'?note.trim().slice(0,1000):'';
  if(!['meeting','proposal','won','lost'].includes(event)||!label||
   event==='meeting'&&(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(appointment||'')||!Number.isFinite(Date.parse(appointment))))return 'Confirme os dados do evento.';
  const evidence={note:label,...(event==='meeting'?{appointment}:{}),confirmedBy:actor};
  const result=advance(lead,settings,event,evidence,actor,{reason:body.reason,final:body.final,closed_on:body.closed_on},true);
  if(!result||result.error)return result?.error||'Nenhuma transição válida configurada para este evento.';
  return result.message;
 });
}
function claim(demoWorkspace){
 return tx(()=>{
  const now=Date.now();
  const expired=demoWorkspace?[]:all(`SELECT q.message_id,q.workspace_id,q.lead_id FROM crm_sdr_queue q WHERE q.state='working' AND q.claimed_at<? LIMIT 25`,now-5*60000);
  for(const item of expired){
   queueState(item.message_id,'review');
   const lead=leadFor(item.workspace_id,item.lead_id);
   const state=leadSdrState(item.workspace_id,item.lead_id);
   if(lead&&state?.mode==='sdr'&&!state.opted_out_at)handoff(lead,item.message_id,'Envio anterior sem confirmação. Revise a conversa antes de responder.');
  }
  const item=get(selectQueue+` WHERE q.state='queued' AND (? IS NULL OR (q.workspace_id=? AND c.mode='demo')) AND NOT EXISTS (SELECT 1 FROM crm_sdr_queue j
   WHERE j.workspace_id=q.workspace_id AND j.lead_id=q.lead_id AND j.state='working') ORDER BY q.message_id LIMIT 1`,demoWorkspace,demoWorkspace);
  if(!item)return null;
  run("UPDATE crm_sdr_queue SET state='working',claimed_at=? WHERE message_id=?",now,item.message_id);
  return item;
 });
}
function processAnalysis(item,analysis,settingsVersion){
 return tx(()=>{
  const current=get(selectQueue+' WHERE q.message_id=?',item.message_id);
  const lead=leadFor(item.workspace_id,item.lead_id),settings=readSdrSettings(item.workspace_id);
  if(analysis.used)usage(item.workspace_id,'ai_requests');
  usage(item.workspace_id,'ai_tokens',analysis.units);
  if(current?.state!=='working')return null;
  if(!eligible(current,lead,settings,Date.now())||settings.version!==settingsVersion){
   queueState(item.message_id,'review');
   if(lead&&current.lead_mode==='sdr'&&!current.opted_out_at&&lead.stage_kind==='open'&&lead.version===current.version)
    handoff(lead,item.message_id,'Atendimento fora das regras atuais de horário ou canal.');
   return null;
  }
  const literal=normalizeSdr(item.body);
  for(const answer of analysis.answers){
   const field=settings.questions.find(q=>q.id===answer?.field);
   const value=typeof answer?.value==='string'?answer.value.trim().slice(0,250):'';
   if(!field||!value||!literal.includes(normalizeSdr(value)))continue;
   run(`INSERT INTO crm_sdr_answers VALUES (?,?,?,?,?) ON CONFLICT(workspace_id,lead_id,field)
    DO UPDATE SET value=excluded.value,message_id=excluded.message_id WHERE excluded.message_id>=message_id`,
    item.workspace_id,item.lead_id,field.id,value,item.message_id);
  }
  const saved=Object.fromEntries(sdrAnswers(item.workspace_id,item.lead_id).map(a=>[a.field,a.value]));
  const {missing,mismatch,qualified,prequalified}=evaluate(settings,saved);
  const startCalls=qualified||prequalified;
  const inside=settings.inside?.enabled;
  const outside=inside&&!inBusinessHours(settings,item.timezone,item.occurred_at);
  if(outside){
   const due=businessDue(settings,item.timezone,item.occurred_at);
   if(!current.first_reply_at)trigger(item.workspace_id,item.lead_id,'opening',item.message_id,item.occurred_at,item.platform);
   createTask(item.workspace_id,item.lead_id,'opening','Retomar pré-qualificação na abertura',due||Date.now());
  }
  const previous=inside&&!analysis.summary?leadSdrState(item.workspace_id,item.lead_id)?.summary:'';
  const narrative=inside&&analysis.summary?'Resumo IA · '+analysis.summary+' · ':
   previous?.startsWith('Resumo IA · ')?previous.split(' · ').slice(0,2).join(' · ')+' · ':'';
  if(inside){
   const summary=narrative+settings.questions.map(q=>q.id+': '+(saved[q.id]||'pendente')).join(' · ');
   run('UPDATE crm_sdr_state SET summary=? WHERE workspace_id=? AND lead_id=?',summary.slice(0,1500),item.workspace_id,item.lead_id);
  }
  const events=[];
  if(!inside&&analysis.event==='negotiation'&&negotiationRequested(item.body))events.push('negotiation');
  else if(startCalls)events.push('qualified');
  else if(Object.keys(saved).length)events.push('qualifying');
  const next=settings.questions.find(q=>!Object.hasOwn(saved,q.id));
  const evidence={messageId:item.message_id};
  const shouldHandoff=inside&&!next||analysis.event==='human'||mismatch||startCalls||
   analysis.event==='unknown'&&current.first_reply_at&&!analysis.reply;
  let transfer;
  if(shouldHandoff){
   const issue=mismatch?'Revise a compatibilidade com os critérios da empresa.':prequalified?'Pré-qualificação concluída. MQL pendente de venda ganha.':qualified?'Qualificação concluída.':'Solicitação de humano ou contexto que exige revisão.';
   const context=settings.questions.filter(q=>saved[q.id]).map(q=>q.id+': '+saved[q.id]).join(' · ');
   transfer={summary:`${narrative}${issue}${context?' '+context:''}${missing.length?' Pendências: '+missing.map(q=>q.id).join(', ')+'.':''} Próxima ação: conferir conversa e retornar.`,
    cycle:startCalls&&analysis.event!=='human'};
   if(!inside||current.first_reply_at||analysis.event==='human'&&!humanRequested(item.body)){
    let latest=lead;
    if(analysis.event!=='human')for(const event of events){
     const result=advance(latest,settings,event,evidence);
     if(result&&!result.error)latest=leadFor(item.workspace_id,item.lead_id);
    }
    handoff(latest,item.message_id,transfer.summary,systemActor,transfer.cycle&&latest.stage_id===settings.rules.qualified);
    queueState(item.message_id,'done');
    return null;
   }
   if(analysis.event==='human')events.length=0;
  }
  const schedule=outside?'Equipe disponível '+settings.days.map(d=>['dom','seg','ter','qua','qui','sex','sáb'][d]).join(', ')+', das '+settings.start+' às '+settings.end+' ('+item.timezone+'), exceto feriados.':null;
  const reply=[!current.first_reply_at?(inside?agentFor(settings,item.platform)?.greeting||settings.inside.greeting:'Olá! Aqui é o atendimento comercial.'):null,!current.first_reply_at?schedule:null,analysis.reply,transfer?'A equipe dará continuidade ao seu atendimento.':next?.label].filter(Boolean).join(' ').trim();
  if(!reply||reply.length>1000){
   handoff(lead,item.message_id,'Não há uma resposta confiável nas regras ou na base de conhecimento.');
   queueState(item.message_id,'review');
   return null;
  }
  const outgoing=get(`INSERT INTO crm_sdr_messages(workspace_id,channel_id,contact_id,lead_id,direction,body,occurred_at,actor,status)
   VALUES (?,?,?,?,'out',?,?,?,'sending') RETURNING id`,item.workspace_id,item.channel_id,item.recipient,item.lead_id,reply,Date.now(),systemActor);
  usage(item.workspace_id,'message_attempts');
  return {outgoing:outgoing.id,reply,events,evidence,settingsVersion,transfer};
 });
}
function updateLastContact(workspace,lead,now){
 const stamp=new Date(now).toISOString();
 run(`UPDATE crm_lead_pipeline SET last_contact_at=? WHERE workspace_id=? AND lead_id=?
  AND (last_contact_at IS NULL OR julianday(last_contact_at)<julianday(?))`,stamp,workspace,lead,stamp);
}
function finishSend(item,prepared,providerId,failed){
 tx(()=>{
  const current=get(selectQueue+' WHERE q.message_id=?',item.message_id);
  if(current?.state!=='working')return;
  const now=Date.now();
  run('UPDATE crm_sdr_messages SET status=?,provider_id=?,occurred_at=? WHERE workspace_id=? AND id=?',
   providerId?'accepted':failed?'failed':'uncertain',providerId||null,now,item.workspace_id,prepared.outgoing);
  const lead=leadFor(item.workspace_id,item.lead_id);
  const settings=readSdrSettings(item.workspace_id);
  if(!providerId){
   if(lead&&current.lead_mode==='sdr'&&!current.opted_out_at)
    handoff(lead,item.message_id,'O envio não foi confirmado. Confira a conversa antes de tentar novamente.');
   queueState(item.message_id,'review');
   return;
  }
  updateLastContact(item.workspace_id,item.lead_id,now);
  usage(item.workspace_id,'messages_sent');
  const first=!current.first_reply_at;
  run('UPDATE crm_sdr_state SET first_reply_at=COALESCE(first_reply_at,?) WHERE workspace_id=? AND lead_id=?',now,item.workspace_id,item.lead_id);
  if(eligible(current,lead,settings,now)&&settings.version===prepared.settingsVersion){
   let latest=lead;
   for(const event of [...(first?['first_reply']:[]),...prepared.events]){
    const result=advance(latest,settings,event,event==='first_reply'?{messageId:prepared.outgoing}:prepared.evidence);
    if(result&&!result.error)latest=leadFor(item.workspace_id,item.lead_id);
    if(result?.error)handoff(latest,item.message_id,result.error);
   }
   if(!prepared.transfer&&current.last_inbound_at===item.last_inbound_at)
    trigger(item.workspace_id,item.lead_id,'silent',prepared.outgoing,now,item.platform);
   if(prepared.transfer&&leadSdrState(item.workspace_id,item.lead_id).mode==='sdr'){
    handoff(latest,item.message_id,prepared.transfer.summary,systemActor,prepared.transfer.cycle&&latest.stage_id===settings.rules.qualified);
   }
   run("UPDATE crm_sdr_queue SET version=? WHERE workspace_id=? AND lead_id=? AND state='queued' AND version=?",
    latest.version,item.workspace_id,item.lead_id,lead.version);
  }
  queueState(item.message_id,'done');
 });
}
async function processNext(demoWorkspace){
 const item=claim(demoWorkspace);
 if(!item)return false;
 const settings=readSdrSettings(item.workspace_id),lead=leadFor(item.workspace_id,item.lead_id);
 const answers=Object.fromEntries(sdrAnswers(item.workspace_id,item.lead_id).map(a=>[a.field,a.value]));
 const preview=eligible(item,lead,settings,Date.now());
 const analysis=preview?await analyzeMessage(item,settings,answers,settings.questions.find(q=>!Object.hasOwn(answers,q.id)),
  sdrMessages(item.workspace_id,item.lead_id).slice(0,6).map(({body,direction})=>({body,direction}))):{answers:[],units:0,used:false};
 const prepared=processAnalysis(item,analysis,settings?.version);
 if(!prepared)return true;
 let providerId,failed;
 try{
  providerId=await sendChannelMessage({mode:item.mode,platform:item.platform,secret:item.secret,workspace_id:item.workspace_id,external_id:item.external_id},item.recipient,prepared.reply);
 }catch(error){failed=error.definite;}
 finishSend(item,prepared,providerId,failed);
 return true;
}
export async function drainSdr(limit=10,demoWorkspace=null){
 for(let i=0;i<limit&&await processNext(demoWorkspace);i++){}
}
export function startSdrWorker(){
 let running=false;
 async function work(){
  if(running)return;
  running=true;
  try{await drainSdr();sweepSdrFollowups(Date.now());}catch(error){console.warn('Fila SDR indisponível',error.code||error.name);}
  finally{running=false;}
 }
 const timer=setInterval(work,5000);timer.unref();
}

export const sdrContacts=(workspace,lead)=>all(`SELECT k.channel_id,k.external_id,k.last_inbound_at,k.template_consent_at,c.platform,c.label,c.enabled
 FROM crm_sdr_contacts k JOIN crm_sdr_channels c ON c.workspace_id=k.workspace_id AND c.id=k.channel_id
 WHERE k.workspace_id=? AND k.lead_id=? ORDER BY k.last_inbound_at DESC`,workspace,lead);
function authorizedLead(workspace,id,email){
 const actor=get(`SELECT m.role FROM crm_memberships m JOIN crm_workspaces w ON w.id=m.workspace_id AND w.active=1
  WHERE m.workspace_id=? AND m.user_email=? AND m.active=1`,workspace,email);
 const lead=leadFor(workspace,id);
 if(!actor||!lead||!leadSdrState(workspace,id)||!manager(actor.role)&&!(actor.role==='sales'&&lead.owner_email===email))return null;
 return lead;
}
export function setSdrMode(workspace,id,email,mode){
 return tx(()=>{
  const lead=authorizedLead(workspace,id,email),state=leadSdrState(workspace,id);
  if(!lead)return 'Lead indisponível.';
  if(!['sdr','human'].includes(mode))return 'Selecione um modo de atendimento válido.';
  if(mode==='sdr'&&(state.opted_out_at||lead.stage_kind!=='open'))return 'Este lead está encerrado ou pediu a interrupção do contato.';
  if(mode===state.mode)return 'Modo de atendimento mantido.';
  if(mode==='sdr')cancelCalls(workspace,id);
  if(mode==='human')run("UPDATE crm_sdr_tasks SET completed_at=? WHERE workspace_id=? AND lead_id=? AND completed_at IS NULL AND (dedup_key='opening' OR dedup_key LIKE 'rule:silent:%')",Date.now(),workspace,id);
  run('UPDATE crm_sdr_state SET mode=? WHERE workspace_id=? AND lead_id=?',mode,workspace,id);
  run('UPDATE crm_lead_pipeline SET owner_email=COALESCE(owner_email,?),version=version+1 WHERE workspace_id=? AND lead_id=?',
   mode==='human'?email:null,workspace,id);
  run("UPDATE crm_sdr_queue SET state='review' WHERE workspace_id=? AND lead_id=? AND state='queued'",workspace,id);
  recordLeadEvent(workspace,id,email,'inbox',{note:mode==='human'?'Atendimento assumido por vendedor.':'SDR reativado pelo vendedor.'});
  return mode==='human'?'Atendimento assumido. SDR pausado.':'SDR reativado para as próximas mensagens.';
 });
}
function channelContact(workspace,lead,channel,external){
 return get(`SELECT c.*,k.external_id AS recipient,k.last_inbound_at,k.template_consent_at FROM crm_sdr_contacts k
  JOIN crm_sdr_channels c ON c.workspace_id=k.workspace_id AND c.id=k.channel_id AND c.enabled=1
  WHERE k.workspace_id=? AND k.lead_id=? AND k.channel_id=? AND k.external_id=?`,workspace,lead,channel,external);
}
export function grantTemplateConsent(workspace,id,email,channel,recipient,note){
 return tx(()=>{
  if(!authorizedLead(workspace,id,email)||channelContact(workspace,id,channel,recipient)?.platform!=='whatsapp'||
     typeof note!=='string'||note.trim().length<10||note.length>500)return 'Confirme a autorização e registre a evidência.';
  const optOut=leadSdrState(workspace,id).opted_out_at;
  if(optOut)return 'Há um pedido de interrupção registrado. O envio está bloqueado.';
  run('UPDATE crm_sdr_contacts SET template_consent_at=? WHERE workspace_id=? AND lead_id=? AND channel_id=? AND external_id=?',
   Date.now(),workspace,id,channel,recipient);
  recordLeadEvent(workspace,id,email,'inbox',{note:'Permissão de contato registrada. Evidência: '+note.trim()});
  return 'Permissão de contato registrada.';
 });
}
export async function sendSdrManual(workspace,id,email,body){
 const lead=authorizedLead(workspace,id,email);
 if(!lead)return 'Lead indisponível.';
 const channel=channelContact(workspace,id,body.channel,body.recipient);
 const state=leadSdrState(workspace,id);
 if(!channel||state.opted_out_at)return 'Canal indisponível ou contato bloqueado.';
 const text=typeof body.text==='string'?body.text.trim():'';
 const name=typeof body.template==='string'?body.template.trim():'';
 const language=typeof body.language==='string'?body.language.trim():'';
 const nonce=body.nonce;
 const template=name?{name,language}:null;
 if(body.confirm!=='yes'||typeof nonce!=='string'||! /^[a-f0-9-]{36}$/.test(nonce))return 'Revise a mensagem e confirme o envio.';
 if(template){
  if(channel.platform!=='whatsapp'||!channel.template_consent_at||!/^[a-z0-9_]{1,128}$/.test(name)||!/^[a-z]{2}(?:_[A-Z]{2})?$/.test(language))
   return 'Escolha um modelo do WhatsApp e registre a autorização do contato.';
  try{if(!await approvedTemplate(channel,name,language))return 'Use um modelo aprovado, no idioma correto e sem variáveis.';}
  catch{return 'Não foi possível consultar a aprovação do modelo na Meta.';}
 }else if(!text||text.length>1000)return 'Informe uma mensagem de até mil caracteres.';
 const attempt=tx(()=>{
  if(!authorizedLead(workspace,id,email)||leadSdrState(workspace,id).opted_out_at)return null;
  const fresh=channelContact(workspace,id,body.channel,body.recipient);
  const now=Date.now();
  if(!fresh||fresh.secret!==channel.secret||fresh.mode!==channel.mode||template&&!fresh.template_consent_at||
     !template&&now-fresh.last_inbound_at>=24*hour)return null;
  const outgoing=get(`INSERT INTO crm_sdr_messages(workspace_id,channel_id,contact_id,lead_id,direction,body,kind,occurred_at,actor,status,request_key)
   VALUES (?,?,?,?,'out',?,?,?,?,'sending',?) ON CONFLICT DO NOTHING RETURNING id`,workspace,channel.id,channel.recipient,id,
   template?'Modelo: '+name+' ('+language+')':text,template?'template':'text',now,email,nonce);
  if(!outgoing)return null;
  run("UPDATE crm_sdr_state SET mode='human' WHERE workspace_id=? AND lead_id=?",workspace,id);
  run('UPDATE crm_lead_pipeline SET version=version+1 WHERE workspace_id=? AND lead_id=?',workspace,id);
  usage(workspace,'message_attempts');
  return outgoing.id;
 });
 if(!attempt)return 'Envio já registrado ou janela indisponível. Para WhatsApp fora da janela use modelo aprovado e autorização.';
 let providerId,definite;
 try{providerId=await sendChannelMessage(channel,channel.recipient,text,template);}
 catch(error){definite=error.definite;}
 tx(()=>{
  const now=Date.now();
  run('UPDATE crm_sdr_messages SET status=?,provider_id=?,occurred_at=? WHERE workspace_id=? AND id=?',
   providerId?'accepted':definite?'failed':'uncertain',providerId||null,now,workspace,attempt);
  if(providerId){
   updateLastContact(workspace,id,now);
   usage(workspace,'messages_sent');
   run('UPDATE crm_sdr_state SET first_reply_at=COALESCE(first_reply_at,?) WHERE workspace_id=? AND lead_id=?',now,workspace,id);
   recordLeadEvent(workspace,id,email,'contact',{channel:channel.platform,note:'Mensagem enviada ao provedor.',evidence:attempt});
  }
 });
 return providerId?'Mensagem aceita pelo canal.':'Envio não confirmado. Consulte o histórico antes de tentar novamente.';
}
export async function completeSdrTask(workspace,id,email,task,outcome){
 const result=tx(()=>{
  if(!authorizedLead(workspace,id,email)||!Number.isSafeInteger(task))return 'Tarefa indisponível.';
  const row=get('SELECT * FROM crm_sdr_tasks WHERE workspace_id=? AND lead_id=? AND id=? AND completed_at IS NULL',workspace,id,task);
  if(row?.dedup_key.startsWith('call:')){
   const [,cycle,index]=row.dedup_key.split(':'),n=Number(index);
   const settings=readSdrSettings(workspace),lead=leadFor(workspace,id);
   const tz=get('SELECT timezone FROM crm_workspaces WHERE id=?',workspace).timezone;
   const now=Date.now();
   if(!['answered','missed','cancel'].includes(outcome)||leadSdrState(workspace,id).opted_out_at)return 'Resultado inválido.';
   if(outcome==='missed'&&now<row.due_at)return 'Aguarde o prazo da tentativa.';
   if(outcome==='missed'&&n<3&&settings.inside?.enabled){
    const due=n===1?businessDue(settings,tz,now,settings.inside.secondMinutes):thirdDue(settings,tz,now);
    if(!due)return 'Revise o calendário da empresa.';
    scheduleCall(lead,cycle,n+1,due);
   }
   const label={answered:'Atendida',missed:'Sem resposta',cancel:'Cancelada'}[outcome];
   run('UPDATE crm_sdr_tasks SET title=?,completed_at=? WHERE workspace_id=? AND lead_id=? AND id=?','Ligação '+n+'/3 · '+label,now,workspace,id,task);
   if(outcome==='answered')ensureFollowUp(lead,'discovery:'+cycle,'Aprofundar necessidade, avaliar amostra e preparar orçamento',now);
   recordLeadEvent(workspace,id,email,'inbox',{note:'Ligação '+n+' · '+label,taskId:task,outcome});
   if(outcome==='missed'&&n<3&&settings.auto&&settings.inside?.enabled&&settings.inside.video){
    const channel=get(`SELECT c.*,k.external_id AS recipient,k.last_inbound_at FROM crm_sdr_messages m
     JOIN crm_sdr_contacts k ON k.workspace_id=m.workspace_id AND k.channel_id=m.channel_id AND k.external_id=m.contact_id AND k.lead_id=m.lead_id
     JOIN crm_sdr_channels c ON c.workspace_id=m.workspace_id AND c.id=m.channel_id
     WHERE m.workspace_id=? AND m.lead_id=? AND m.id=? AND m.direction='in' AND c.enabled=1 AND c.platform='whatsapp' AND c.mode='live'`,workspace,id,Number(cycle));
    if(!channel||now-channel.last_inbound_at>=24*hour||now<channel.last_inbound_at){
     const note='Vídeo não enviado. Canal WhatsApp Cloud indisponível ou janela de 24 horas encerrada.';
     recordLeadEvent(workspace,id,email,'inbox',{note,taskId:task});
     return note;
    }
    const message=get(`INSERT INTO crm_sdr_messages(workspace_id,channel_id,contact_id,lead_id,direction,body,kind,occurred_at,actor,status)
     VALUES (?,?,?,?,'out',?,'video',?,?,'sending') RETURNING id`,workspace,channel.id,channel.recipient,id,'Vídeo · tentativa '+n,now,email);
    usage(workspace,'message_attempts');
    return {channel,message,video:settings.inside.video};
   }
   return 'Resultado registrado.';
  }
  const change=run('UPDATE crm_sdr_tasks SET completed_at=? WHERE workspace_id=? AND lead_id=? AND id=? AND completed_at IS NULL',
   Date.now(),workspace,id,task);
  if(change.changes)recordLeadEvent(workspace,id,email,'inbox',{note:'Tarefa comercial concluída.',taskId:task});
  return change.changes?'Tarefa concluída.':'Tarefa indisponível ou já concluída.';
 });
 if(typeof result==='string')return result;
 const {channel,message,video}=result;
 let provider=null,status='uncertain';
 try{
  provider=await sendChannelMessage(channel,channel.recipient,'',null,video);
  status='accepted';
 }catch(error){if(error.definite)status='failed';}
 const note=provider?'Vídeo aceito pelo WhatsApp.':status==='failed'?'Vídeo recusado pelo WhatsApp.':'Envio do vídeo sem confirmação. Confira o canal antes de reenviar.';
 tx(()=>{
  run('UPDATE crm_sdr_messages SET provider_id=?,status=? WHERE workspace_id=? AND lead_id=? AND id=?',provider,status,workspace,id,message.id);
  if(provider)usage(workspace,'messages_sent');
  recordLeadEvent(workspace,id,email,'inbox',{note,taskId:task});
 });
 return note;
}
export function confirmSdrIdentity(workspace,id,related,email,note){
 return tx(()=>{
  if(typeof related!=='string'||id===related||!authorizedLead(workspace,id,email)||!authorizedLead(workspace,related,email)||
   typeof note!=='string'||note.trim().length<10||note.length>500)return 'Confirme a referência e como verificou a identidade.';
  const platforms=new Set([...sdrContacts(workspace,id),...sdrContacts(workspace,related)].map(c=>c.platform));
  if(platforms.size<2)return 'Selecione registros de canais diferentes.';
  const ordered=[id,related].sort();
  const added=run('INSERT INTO crm_sdr_identity_links VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING',
   workspace,...ordered,note.trim(),email,Date.now());
  const cancellation=[id,related].map(leadId=>leadSdrState(workspace,leadId).opted_out_at).find(Boolean);
  if(cancellation)blockIdentity(workspace,id,cancellation);
  if(added.changes)for(const leadId of ordered)
   recordLeadEvent(workspace,leadId,email,'inbox',{note:'Identidade entre canais confirmada. '+note.trim()});
  return 'Vínculo de identidade registrado.';
 });
}
export function sdrIdentityLinks(workspace,id,owner){
 return all(`SELECT links.lead_id,links.note FROM
  (SELECT CASE WHEN lead_a=? THEN lead_b ELSE lead_a END AS lead_id,note FROM crm_sdr_identity_links
   WHERE workspace_id=? AND (lead_a=? OR lead_b=?)) AS links
  JOIN crm_lead_pipeline p ON p.workspace_id=? AND p.lead_id=links.lead_id
  WHERE (? IS NULL OR p.owner_email=?)`,id,workspace,id,id,workspace,owner,owner);
}
let lastFollowupSweep=0;
function sweepSdrFollowups(now){
 if(now-lastFollowupSweep<60000)return;
 lastFollowupSweep=now;
 tx(()=>overdueRules(now));
 const due=all(`SELECT m.id,m.workspace_id,m.lead_id,m.occurred_at+COALESCE(json_extract(k.data,'$.followupHours'),72)*3600000 AS due_at
  FROM crm_sdr_messages m JOIN crm_sdr_contacts c ON c.workspace_id=m.workspace_id AND c.channel_id=m.channel_id AND c.external_id=m.contact_id
  JOIN crm_sdr_state s ON s.workspace_id=m.workspace_id AND s.lead_id=m.lead_id AND s.opted_out_at IS NULL
  JOIN crm_lead_pipeline l ON l.workspace_id=m.workspace_id AND l.lead_id=m.lead_id
  JOIN crm_sdr_settings k ON k.workspace_id=l.workspace_id AND k.pipeline_id=l.pipeline_id
  JOIN crm_pipeline_stages e ON e.workspace_id=l.workspace_id AND e.pipeline_id=l.pipeline_id AND e.id=l.stage_id AND e.kind='open'
  JOIN crm_workspaces w ON w.id=m.workspace_id AND w.active=1
  WHERE COALESCE(json_extract(k.data,'$.inside.enabled'),0)=0 AND m.direction='out' AND m.status='accepted' AND m.occurred_at>=c.last_inbound_at AND m.occurred_at+COALESCE(json_extract(k.data,'$.followupHours'),72)*3600000<=?
   AND m.id=(SELECT MAX(m2.id) FROM crm_sdr_messages m2 WHERE m2.workspace_id=m.workspace_id AND m2.lead_id=m.lead_id AND m2.direction='out' AND m2.status='accepted')
   AND NOT EXISTS(SELECT 1 FROM crm_sdr_tasks t WHERE t.workspace_id=m.workspace_id AND t.lead_id=m.lead_id AND t.dedup_key='followup:'||m.id)
  LIMIT 25`,now);
 if(due.length)tx(()=>{
  for(const item of due){
   const lead=leadFor(item.workspace_id,item.lead_id);
   if(lead?.stage_kind==='open'&&!leadSdrState(item.workspace_id,item.lead_id)?.opted_out_at)
    ensureFollowUp(lead,'followup:'+item.id,'Revisar contato sem retorno',item.due_at);
  }
 });
}
