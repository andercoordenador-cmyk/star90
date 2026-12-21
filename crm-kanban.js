import {trigger} from './inside-automation.js';
import {randomUUID} from 'node:crypto';
import {all,get,run,tx} from './db.js';
import {dateOK} from './method.js';
import {rateLimit} from 'express-rate-limit';
import {fields,sources,manager,matchesLead,normalizeSearch,canWrite,leadFor,leadForMutation,leadsFor,leadHistory,recordLeadEvent,instant,localDay,priorities,salesPipeline,kanbanPath,kanbanUrl,supportsAlert} from './crm-lead-data.js';
import {renderKanban,renderKanbanUpdate} from './crm-kanban-view.js';
import {leadAdvice,askCommercialAi} from './crm-kanban-ai.js';
import {readSdrSettings,sdrPipeline} from './crm-sdr-settings.js';
import {sdrMessages,sdrAnswers,usage} from './crm-sdr.js';

const defaultLimits={first_hours:24,proposal_hours:72,idle_hours:168,proposal_stage:null};
const clean=(value,max=300)=>typeof value==='string'?value.trim().slice(0,max):'';
const failure=(status,error)=>({status,error});
const word=(value,max)=>typeof value==='string'&&value.trim().length<=max;
const validAddress=value=>!value||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const validPhone=value=>!value||/^[+0-9 ().-]{3,40}$/.test(value);
const amount=value=>{
 const raw=clean(value,30);
 if(!/^[0-9]{1,10}(?:[.,][0-9]{1,2})?$/.test(raw))return null;
 const [integer,fraction='']=raw.split(/[.,]/);
 return Number(integer)*100+Number(fraction.padEnd(2,'0'));
};
const membership=(workspace,email)=>get(`SELECT m.role,m.user_email AS email FROM crm_memberships m JOIN crm_workspaces w
 ON w.id=m.workspace_id WHERE m.workspace_id=? AND m.user_email=? AND m.active=1 AND w.active=1`,workspace,email);
const sellers=workspace=>all(`SELECT m.user_email AS email FROM crm_memberships m JOIN users u ON u.email=m.user_email
 WHERE m.workspace_id=? AND m.active=1 AND m.role IN ('owner','admin','sales') AND u.project IS NULL ORDER BY m.user_email`,workspace);
const pipelines=workspace=>all(`SELECT p.id,p.name,l.first_hours,l.proposal_hours,l.idle_hours,l.proposal_stage
 FROM crm_pipelines p LEFT JOIN crm_pipeline_lead_limits l ON l.workspace_id=p.workspace_id AND l.pipeline_id=p.id
 WHERE p.workspace_id=? AND p.archived_at IS NULL ORDER BY p.name,p.id`,workspace);
function configuredStages(workspace,pipeline,stageId=null){
 return all(`SELECT s.id,s.name,s.kind,s.archived_at,l.proposal_stage,group_concat(r.field) AS required_fields
  FROM crm_pipeline_stages s LEFT JOIN crm_lead_stage_requirements r
   ON r.workspace_id=s.workspace_id AND r.pipeline_id=s.pipeline_id AND r.stage_id=s.id
  LEFT JOIN crm_pipeline_lead_limits l ON l.workspace_id=s.workspace_id AND l.pipeline_id=s.pipeline_id
  WHERE s.workspace_id=? AND s.pipeline_id=? AND (? IS NULL OR s.id=?)
  GROUP BY s.id ORDER BY s.position,s.id`,workspace,pipeline,stageId,stageId)
 .map(({required_fields,...stage})=>({...stage,required:required_fields?required_fields.split(',').sort():[]}));
}
function scope(req){
 const workspace=req.crmWorkspace;
 const available=pipelines(workspace.id);
 const pipeline=req.query.pipeline===undefined?available.find(p=>p.id===salesPipeline)||available[0]:available.find(p=>p.id===req.query.pipeline);
 return {workspace,pipeline,available};
}
export function snapshot(req,{includeSellers=true}={}){
 const {workspace,pipeline,available}=scope(req);
 const q=req.query;
 const filters={workspace:workspace.id,pipeline:pipeline?.id,vendedor:clean(q.vendedor),origem:clean(q.origem),atrasados:q.atrasados==='1'?'1':'',
  etapa:clean(q.etapa),inicio:dateOK(q.inicio)&&typeof q.inicio==='string'?q.inicio:'',fim:dateOK(q.fim)&&typeof q.fim==='string'?q.fim:'',
  busca:clean(q.busca,120),alerta:clean(q.alerta,25),visao:q.visao==='lideranca'&&manager(workspace.role)?'lideranca':''};
 const now=Date.now(),day=localDay(now,workspace.timezone);
 const allLeads=pipeline?leadsFor(workspace.id,pipeline.id).filter(l=>
  workspace.role!=='sales'||!(req.user.crmScoped||pipeline.id===sdrPipeline)||l.owner_email===req.user.email):[];
 const limits=pipeline?.first_hours!=null?pipeline:defaultLimits;
 const stages=pipeline?configuredStages(workspace.id,pipeline.id):[];
 const displayedStages=stages.filter(s=>!s.archived_at||allLeads.some(l=>l.stage_id===s.id));
 const rows=allLeads.map(lead=>({...lead,reasons:priorities(lead,limits,day,now),
  enteredOn:filters.inicio||filters.fim?localDay(instant(lead.created),workspace.timezone):''}));
 const search=normalizeSearch(filters.busca);
 const filtered=rows.filter(l=>matchesLead(l,search)&&((!filters.vendedor||(filters.vendedor==='sem-responsavel'?!l.owner_active:l.owner_email===filters.vendedor))&&
  (!filters.origem||l.source===filters.origem)&&(!filters.atrasados||Boolean(l.reasons.overdue))&&
  (!filters.etapa||l.stage_id===filters.etapa)&&(!filters.inicio||l.enteredOn>=filters.inicio)&&(!filters.fim||l.enteredOn<=filters.fim)));
 const inboxBack=q.caixa==='1'?{workspace:workspace.id,canal:clean(q.canal,30),busca:clean(q.buscaCaixa,120),pagina:clean(q.pagina,20)}:null;
 return {workspace,pipeline,available,filters,inboxBack,day,limits,stages:displayedStages,allLeads:rows,filtered,
  sellers:includeSellers?sellers(workspace.id):[],originOptions:[...new Map(rows.map(l=>[l.source,l.sourceName]))]};
}
function createLead(req){
 const {workspace,pipeline}=scope(req);
 if(!pipeline)return failure(404,'Funil indisponível.');
 return tx(()=>{
  const member=membership(workspace.id,req.user.email);
  if(!member||!manager(member.role)&&member.role!=='sales')return failure(403,'Sem permissão para criar leads.');
  const body=req.body;
  const formFields={name:300,company:300,email:254,phone:40,source:30};
  if(Object.entries(formFields).some(([field,limit])=>!word(body[field]??'',limit)))return failure(422,'Confira o tamanho dos campos.');
  const data=Object.fromEntries(Object.entries(formFields).map(([field,limit])=>[field,clean(body[field],limit)]));
  if(!data.name||!validAddress(data.email)||!validPhone(data.phone)||(!data.email&&!data.phone)||
   !['manual','indicacao','outro'].includes(data.source))return failure(422,'Informe um nome e pelo menos um contato válido.');
  const requestedOwner=manager(member.role)?clean(body.owner_email):member.email;
  if(requestedOwner&&!sellers(workspace.id).some(s=>s.email===requestedOwner))return failure(422,'Selecione um responsável ativo.');
  const stages=configuredStages(workspace.id,pipeline.id).filter(s=>s.kind==='open'&&!s.archived_at);
  const entry=pipeline.id===sdrPipeline?readSdrSettings(workspace.id)?.entry:null;
  const stage=stages.find(s=>s.id===entry)||stages[0];
  if(!stage)return failure(422,'O funil precisa de uma etapa inicial aberta.');
  const id=randomUUID(),created=new Date().toISOString();
  run('INSERT INTO leads(id,data,created) VALUES(?,?,?)',id,JSON.stringify(data),created);
  run(`INSERT INTO crm_lead_pipeline(workspace_id,lead_id,pipeline_id,stage_id,owner_email,stage_since)
   VALUES(?,?,?,?,?,?)`,workspace.id,id,pipeline.id,stage.id,requestedOwner||null,created);
  recordLeadEvent(workspace.id,id,member.email,'edited',{note:'Lead cadastrado no CRM.'});
  return {id,message:'Lead cadastrado.'};
 });
}
function edit(req,lead,member){
 const body=req.body;
 const formFields={name:300,company:300,email:254,phone:40,whatsapp:40,source:300,interest:300,next_action:500,follow_up_on:10,notes:2000};
 if(Object.entries(formFields).some(([field,limit])=>!word(body[field]??'',limit)))return failure(422,'Confira o tamanho dos campos.');
 const data=Object.fromEntries(Object.entries(formFields).map(([field,limit])=>[field,clean(body[field],limit)]));
 const value=amount(body.estimated);
 if(!data.name||!validAddress(data.email)||!validPhone(data.phone)||!validPhone(data.whatsapp)||
  (data.follow_up_on&&!dateOK(data.follow_up_on))||(clean(body.estimated)&&value===null)||
  (data.source&&!Object.hasOwn(sources,data.source)&&data.source!==lead.source))return failure(422,'Confira nome, contato, origem, valor e prazo.');
 const owner=manager(member.role)?clean(body.owner_email)||null:lead.owner_email;
 if(owner&&owner!==lead.owner_email&&!sellers(lead.workspace_id).some(s=>s.email===owner))return failure(422,'Escolha um vendedor ativo.');
 const {name,company,email,phone,source,whatsapp,interest,next_action,follow_up_on,notes}=data;
 run('UPDATE leads SET data=? WHERE id=?',JSON.stringify({...lead.data,name,company,email,phone,source:source||lead.source}),lead.lead_id);
 run(`UPDATE crm_lead_pipeline SET owner_email=?,estimated_cents=?,whatsapp=?,interest=?,next_action=?,follow_up_on=?,notes=?,version=version+1
  WHERE workspace_id=? AND lead_id=?`,owner,value,whatsapp||null,interest||null,next_action||null,follow_up_on||null,notes||null,lead.workspace_id,lead.lead_id);
 recordLeadEvent(lead.workspace_id,lead.lead_id,member.email,'edited',{note:'Dados comerciais atualizados.'});
 return {message:'Dados do lead salvos.'};
}
function contact(req,lead,member){
 const note=clean(req.body.note,1500),commitment=clean(req.body.commitment,500);
 const channel=clean(req.body.channel,30);
 if(!note||!word(req.body.note,1500)||!word(req.body.commitment??'',500)||!['Ligação','WhatsApp','E-mail','Reunião','Outro'].includes(channel))
  return failure(422,'Selecione o canal e registre o que foi tratado.');
 const followUp=clean(req.body.follow_up_on,10);
 if(followUp&&(!dateOK(followUp)||!commitment))return failure(422,'Informe uma ação e uma data válida para combinar o retorno.');
 const now=new Date().toISOString();
 const proposalReply=req.body.proposal_reply==='1'&&Boolean(lead.proposal_at);
 run(`UPDATE crm_lead_pipeline SET last_contact_at=?,proposal_replied_at=COALESCE(?,proposal_replied_at),next_action=COALESCE(?,next_action),
  follow_up_on=CASE WHEN ? IS NULL THEN follow_up_on ELSE ? END,version=version+1
  WHERE workspace_id=? AND lead_id=?`,now,proposalReply?now:null,commitment||null,commitment||null,followUp||null,lead.workspace_id,lead.lead_id);
 recordLeadEvent(lead.workspace_id,lead.lead_id,member.email,'contact',{channel,note,commitment,followUp,proposalReply});
 return {message:'Atendimento registrado.'};
}
export function moveLead(req,lead,member,automation){
 const body=req.body;
 const stage=typeof body.stage==='string'&&configuredStages(lead.workspace_id,lead.pipeline_id,body.stage)[0];
 if(!stage||stage.archived_at)return failure(422,'Selecione uma etapa disponível no funil.');
 if(stage.id===lead.stage_id)return {message:'O lead já está nessa etapa.'};
 if(lead.stage_kind!=='open'&&(!manager(member.role)||stage.kind!=='open'))return failure(403,'Somente a liderança pode reabrir um lead encerrado.');
 const suggested=body.origin==='assistant';
 if(suggested){
  const reviewed=req.session.kanbanSuggestion;
  if(reviewed?.workspace!==lead.workspace_id||reviewed.lead!==lead.lead_id||
   reviewed.stage!==stage.id||reviewed.version!==lead.version){
   return failure(409,'A sugestão mudou. Analise este lead novamente antes de confirmar.');
  }
 }
 const reason=stage.kind==='lost'?clean(body.reason,1000):'';
 const final=stage.kind==='won'?amount(body.final):null;
 const closed=stage.kind==='open'?null:body.closed_on;
 if(stage.kind==='lost'&&(!word(body.reason,1000)||!reason))return failure(422,'Informe o motivo da perda para mover o lead.');
 if(stage.kind==='won'&&final===null)return failure(422,'Informe o valor final da venda.');
 if(closed!==null&&(typeof closed!=='string'||!dateOK(closed)))return failure(422,'Informe a data de fechamento.');
 const supplied={...lead};
 for(const field of stage.required){
  const value=clean(body[field],500);
  if(!value)continue;
  if(field==='owner_email'){
   if(!manager(member.role)||!sellers(lead.workspace_id).some(s=>s.email===value))return failure(422,'Selecione um responsável ativo.');
   supplied.owner_active=1;
  }
  if(field==='follow_up_on'&&!dateOK(value))return failure(422,'Informe um prazo válido para o próximo contato.');
  supplied[field]=field==='estimated_cents'?amount(value):value;
 }
 const required=stage.required.filter(field=>field==='owner_email'?!supplied.owner_active:supplied[field]===null||!String(supplied[field]).trim());
 if(required.length)return failure(422,'Preencha antes de mover: '+required.map(field=>fields[field]).join(', ')+'.');
 const now=new Date().toISOString();
 run(`UPDATE crm_lead_pipeline SET stage_id=?,stage_since=?,loss_reason=?,final_cents=?,closed_on=?,owner_email=?,
  interest=?,estimated_cents=?,next_action=?,follow_up_on=?,proposal_at=?,version=version+1 WHERE workspace_id=? AND lead_id=?`,
  stage.id,now,reason||null,final,closed,supplied.owner_email,supplied.interest,supplied.estimated_cents,
  supplied.next_action,supplied.follow_up_on,stage.id===stage.proposal_stage?now:lead.proposal_at,lead.workspace_id,lead.lead_id);
 if(stage.id!==lead.stage_id)run("UPDATE crm_sdr_tasks SET completed_at=?,title=title||' · Cancelada' WHERE workspace_id=? AND lead_id=? AND completed_at IS NULL AND (dedup_key LIKE 'call:%' OR ((dedup_key='opening' OR dedup_key LIKE 'rule:silent:%') AND ?<>'sdr'))",Date.now(),lead.workspace_id,lead.lead_id,automation?.origin||"kanban");
 const movement=recordLeadEvent(lead.workspace_id,lead.lead_id,member.email,'stage',{
  from:lead.stage_name,to:stage.name,fromId:lead.stage_id,toId:stage.id,reason,final,closed,
  origin:automation?.origin||(suggested?'assistant':'kanban'),event:automation?.event,evidence:automation?.evidence
 });
 const key=String(movement.lastInsertRowid??now);
 trigger(lead.workspace_id,lead.lead_id,'stage',key);
 if(stage.kind==='won'&&lead.pipeline_id===sdrPipeline){
  const config=readSdrSettings(lead.workspace_id);
  if(config?.inside?.enabled&&config.inside.mqlOnWin){
   const firstWin=run(`UPDATE crm_sdr_state SET qualified_at=?,mode='human'
    WHERE workspace_id=? AND lead_id=? AND qualified_at IS NULL`,Date.now(),lead.workspace_id,lead.lead_id);
   if(firstWin.changes)trigger(lead.workspace_id,lead.lead_id,'qualified',key);
  }
 }
 if(stage.kind!=='open')trigger(lead.workspace_id,lead.lead_id,stage.kind,key);
 else if(stage.id===stage.proposal_stage||automation?.event==='proposal')trigger(lead.workspace_id,lead.lead_id,'proposal',key);
 return {message:'Lead movido para '+stage.name+'.'};
}
function reportOutcome(req,res,result){
 if(req.get('Accept')==='application/json')return res.status(result.status||200).json(result);
 const filters=req.query;
 const inboxBack=filters.caixa==='1'?{canal:clean(filters.canal,30),busca:clean(filters.buscaCaixa,120),pagina:clean(filters.pagina,20)}:null;
 const query={workspace:req.crmWorkspace.id,pipeline:clean(filters.pipeline),lead:req.params.lead,
  ...Object.fromEntries(['busca','vendedor','origem','atrasados','etapa','inicio','fim','visao','alerta'].map(key=>[key,clean(filters[key])]))};
 if(inboxBack)Object.assign(query,{caixa:'1',canal:inboxBack.canal,buscaCaixa:inboxBack.busca,pagina:inboxBack.pagina});
 if(result.status===403||result.status===404)return res.sendStatus(result.status);
 req.session.kanbanNotice=result.error||result.message;
 return res.locals.go(kanbanUrl(query));
}
function limits(req,res){
 const {workspace,pipeline}=scope(req);
 if(!pipeline)return res.sendStatus(404);
 if(!manager(workspace.role))return res.sendStatus(403);
 const values=['first_hours','proposal_hours','idle_hours'].map(k=>/^[0-9]+$/.test(req.body[k])?Number(req.body[k]):0);
 const stages=configuredStages(workspace.id,pipeline.id).filter(s=>!s.archived_at);
 const stage=stages.find(s=>s.id===req.body.proposal_stage&&s.kind==='open');
 const target=stages.find(s=>s.id===req.body.requirement_stage);
 const required=[req.body.required??[]].flat();
 const back=kanbanUrl({workspace:workspace.id,pipeline:pipeline.id,visao:'lideranca'});
 if(values.some((v,i)=>v<1||v>(i===2?2160:720))||(req.body.proposal_stage&&!stage)||
  (req.body.requirement_stage&&!target)||required.some(k=>!Object.hasOwn(fields,k)))return res.locals.go(back,'Confira os prazos e os campos obrigatórios.');
 const changed=tx(()=>{
  if(!manager(membership(workspace.id,req.user.email)?.role))return false;
  run(`INSERT INTO crm_pipeline_lead_limits VALUES (?,?,?,?,?,?) ON CONFLICT(workspace_id,pipeline_id) DO UPDATE SET
   first_hours=excluded.first_hours,proposal_hours=excluded.proposal_hours,idle_hours=excluded.idle_hours,proposal_stage=excluded.proposal_stage`,
   workspace.id,pipeline.id,...values,stage?.id||null);
  if(target){
   run('DELETE FROM crm_lead_stage_requirements WHERE workspace_id=? AND pipeline_id=? AND stage_id=?',workspace.id,pipeline.id,target.id);
   for(const field of new Set(required))run('INSERT INTO crm_lead_stage_requirements VALUES (?,?,?,?)',workspace.id,pipeline.id,target.id,field);
  }
  return true;
 });
 return changed?res.locals.go(back,'Regras de acompanhamento salvas.'):res.sendStatus(403);
}
export function kanbanRoutes(app){
 app.get(kanbanPath,(req,res)=>{
  const state=snapshot(req);
  if(req.query.pipeline!==undefined&&!state.pipeline)return res.sendStatus(404);
  const selected=req.query.lead===undefined?null:state.allLeads.find(l=>l.lead_id===req.query.lead);
  if(req.query.lead!==undefined&&!selected)return res.sendStatus(404);
  if(req.get('X-Star90-Kanban')==='refresh'&&state.pipeline?.id===sdrPipeline&&!selected)
   return res.json(renderKanbanUpdate(res,state,null,[]));
  const notice=req.session.kanbanNotice;
  state.newLead=req.query.novo==='1';
  state.newDraft=req.session.kanbanNewDraft;
  delete req.session.kanbanNewDraft;
  delete req.session.kanbanNotice;
  return renderKanban(res,state,selected,selected?leadHistory(state.workspace.id,selected.lead_id):[],notice);
 });
 app.post(kanbanPath+'/novo',(req,res)=>{
  const result=createLead(req);
  if(result.status===403||result.status===404)return res.sendStatus(result.status);
  const {workspace,pipeline}=scope(req);
  req.session.kanbanNotice=result.error||result.message;
  if(result.error)req.session.kanbanNewDraft=Object.fromEntries(
   ['name','company','email','phone','source','owner_email'].map(field=>[field,clean(req.body[field])]));
  return res.locals.go(kanbanUrl({workspace:workspace.id,pipeline:pipeline.id,lead:result.id,novo:result.error?'1':''}));
 });
 for(const [suffix,apply] of [['editar',edit],['atendimento',contact],['mover',moveLead]]){
  app.post(kanbanPath+'/lead/:lead/'+suffix,(req,res)=>{
   let result;
   try{
    result=tx(()=>{
     const workspace=req.crmWorkspace.id;
     const lead=leadForMutation(workspace,req.params.lead,req.user.email);
     if(!lead)return failure(404,'Lead indisponível.');
     const member={role:lead.actor_role,email:req.user.email};
     if(!canWrite(member,lead))return failure(403,'Você não tem permissão para alterar este lead.');
     if(String(lead.version)!==req.body.version)return failure(409,'O lead mudou em outra sessão. Recarregue o quadro e tente novamente.');
     return apply(req,lead,member);
    });
   }catch(error){
    console.error('Falha ao atualizar lead',error.code||error.name);
    result=failure(500,'Não foi possível salvar. A etapa original foi mantida. Atualize o quadro antes de tentar novamente.');
   }
   if(suffix==='mover'&&!result.error&&req.get('Accept')==='application/json'&&req.get('X-Star90-Kanban')==='board'){
    try{
     const state=snapshot(req,{includeSellers:Boolean(req.query.lead)});
     if(!state.pipeline)throw Error('pipeline indisponível');
     const selected=state.allLeads.find(lead=>lead.lead_id===req.query.lead);
     result.board=renderKanbanUpdate(res,state,selected,selected?leadHistory(state.workspace.id,selected.lead_id):[]);
    }catch(error){
     console.error('Falha ao renderizar Kanban salvo',error.code||error.name);
    }
   }
   return reportOutcome(req,res,result);
  });
 }
 app.post(kanbanPath+'/configurar',limits);
 const aiLimit=rateLimit({windowMs:60_000,limit:15,message:{error:'Aguarde um minuto antes de pedir outra resposta.'}});
 app.post(kanbanPath+'/lead/:lead/assistente',aiLimit,async(req,res)=>{
  const workspace=req.crmWorkspace;
  const lead=leadFor(workspace.id,req.params.lead);
  if(!lead||workspace.role==='sales'&&(req.user.crmScoped||lead.pipeline_id===sdrPipeline)&&lead.owner_email!==req.user.email)return res.sendStatus(404);
  const history=leadHistory(workspace.id,lead.lead_id);
  const stages=configuredStages(workspace.id,lead.pipeline_id).filter(s=>!s.archived_at);
  const isSdr=lead.pipeline_id===sdrPipeline;
  const conversation=isSdr?sdrMessages(workspace.id,lead.lead_id).slice(0,12):[];
  const answers=isSdr?sdrAnswers(workspace.id,lead.lead_id):[];
  const result=await leadAdvice(lead,history,stages,localDay(Date.now(),workspace.timezone),{
   conversation,answers,company:isSdr?workspace.name:'STAR 90',
   onUsage:isSdr?({tokens})=>{usage(workspace.id,'ai_requests');usage(workspace.id,'ai_tokens',tokens);}:undefined
  });
  const active=membership(workspace.id,req.user.email);
  const latest=leadFor(workspace.id,lead.lead_id);
  if(!active||!latest||active.role==='sales'&&(req.user.crmScoped||isSdr)&&latest.owner_email!==req.user.email)return res.sendStatus(403);
  const stage=canWrite(active,latest)&&latest.version===lead.version?result.stage:null;
  if(stage)req.session.kanbanSuggestion={workspace:workspace.id,lead:lead.lead_id,stage,version:lead.version};
  return res.json({...result,stage});
 });
 app.post(kanbanPath+'/pergunta',aiLimit,async(req,res)=>{
  const state=snapshot(req);
  if(!manager(state.workspace.role))return res.sendStatus(403);
  const question=clean(req.body.pergunta,500);
  if(!question)return res.status(422).json({error:'Escreva uma pergunta para consultar os dados.'});
  const normalized=question.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
  const key=/proposta|retorno/.test(normalized)?(/hoje/.test(normalized)?'return-today':'proposal'):
   /primeiro|primeira/.test(normalized)?'first':/follow|vencid/.test(normalized)?'overdue':
   /parad|gargalo|etapa/.test(normalized)?'idle':'';
  if(!key)return res.status(422).json({error:'Consulte propostas, primeiro contato, follow-ups vencidos ou negócios parados por etapa.'});
  const matches=state.filtered.filter(l=>supportsAlert(l,key,state.day));
  const groups=state.stages.map(s=>({etapa:s.name,total:matches.filter(l=>l.stage_id===s.id).length})).filter(s=>s.total).sort((a,b)=>b.total-a.total);
  const message=key==='idle'&&groups.length?`${groups[0].etapa} tem ${groups[0].total} de ${matches.length} lead(s) parado(s).`:
   `${matches.length} lead(s) atendem ao critério nos filtros selecionados.`;
  const answer=await askCommercialAi('Explique a resposta e os números fornecidos em até duas frases.',{pergunta:question,criterio:key,total:matches.length,etapas:groups});
  if(!manager(membership(state.workspace.id,req.user.email)?.role))return res.sendStatus(403);
  return res.json({message,answer,link:kanbanUrl({...state.filters,visao:'lideranca',alerta:key})});
 });
}
