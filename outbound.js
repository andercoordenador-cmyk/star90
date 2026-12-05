import {randomUUID} from 'node:crypto';
import {rateLimit} from 'express-rate-limit';
import {z} from 'zod';
import {all,get,run,tx} from './db.js';
import {dateOK,today} from './method.js';
import {defaultWorkspace} from './crm-lead-data.js';
import {button,esc} from './view.js';
import {cnpjMessages,lookupCnpj,normalizeCnpj} from './cnpj-lookup.js';
import {catalogCoverage,cnpjRoot,discoverCnpj,suggestedCnpjContact} from './outbound-cnpj-catalog.js';
import {aiConfigured,companyKey,discover,domainOf,ignoredDomains,publicEmail,qualify,safeUrl,searchConfigured} from './outbound-research.js';
import {renderOutbound,channels,outcomes} from './outbound-view.js';
import {cadenceAction,cadenceFor,cadencePanel,cancelOutboundCadence,changeQueuedDraft,markOutboundResponse,optOutFooter,parseCadenceSchedule,startCadence} from './outbound-cadence.js';
import {cadenceStatus} from './outbound-cadence-view.js';

const path='/admin/prospeccao';
const optOut='/prospeccao/descadastro/';
const limited=(limit)=>rateLimit({windowMs:15*60_000,limit});
const searchLimit=limited(6),cnpjLimit=limited(10),optOutLimit=limited(15),qualifyLimit=limited(15);
const bounded=(size)=>z.string().trim().max(size);
const optional=(size)=>bounded(size).default('');
const publicUrl=optional(300).refine(value=>!value||Boolean(safeUrl(value))).transform(value=>value?safeUrl(value).href:'');
const profile=z.object({segment:bounded(100).min(2),region:bounded(100).min(2),size:optional(100)});
const prospectInput=z.object({
 name:optional(160),industry:optional(160),region:optional(160),site:publicUrl,source:publicUrl,
 email:optional(254).refine(value=>!value||(z.email().safeParse(value).success&&publicEmail.test(value))),channelUrl:publicUrl,contactSource:publicUrl,
 signal:optional(450),signalSource:publicUrl,signalVerified:z.literal('1').optional(),fact:optional(300),
 matchReason:optional(300),justification:optional(300),hypothesis:optional(240).refine(value=>!value||value.endsWith('?')),
 role:optional(100),nextAction:optional(200),draft:optional(1500),revision:optional(16),cnpj:optional(30)
});
const contactInput=z.object({
 entry:z.uuid(),day:z.string().refine(dateOK),
 channel:z.enum(Object.keys(channels)),outcome:z.enum(Object.keys(outcomes))
});
const cap=(value,maximum)=>value===undefined||value===''||!Number.isSafeInteger(Number(value))||Number(value)<0?maximum:Math.min(Number(value),maximum);
const leadLimit=()=>cap(process.env.OUTBOUND_DAILY_LEADS,15);
const approvalLimit=()=>cap(process.env.OUTBOUND_DAILY_SENDS,5);
const leadUsage=day=>get('SELECT count(*) AS total FROM outbound_prospects WHERE day=?',day).total;
const approvalUsage=day=>get('SELECT count(*) AS total FROM outbound_approvals WHERE day=?',day).total;
const openProspect=id=>get('SELECT * FROM outbound_prospects WHERE id=? AND opted_out=0',id);
const parseRow=row=>row&&{...row,data:JSON.parse(row.data)};
const detailUrl=id=>path+'?empresa='+encodeURIComponent(id)+'#qualificar';
const consentFooter=optOutFooter;
const draftQuestions={
 propostas:'Podemos marcar uma conversa breve para entender como vocês acompanham as propostas?',
 retornos:'Faz sentido marcar um diagnóstico rápido sobre a rotina de retorno das propostas?',
 diagnostico:'Vocês teriam disponibilidade para uma conversa breve de diagnóstico comercial?'
};
function draftFor(data){
 const shortSignal=data.signal?.length>160?data.signal.slice(0,157).trimEnd()+'…':data.signal;
 const opening=data.signalVerified&&data.signalSource&&shortSignal?'Vi este trecho sobre a empresa: “'+shortSignal+'”. ':'';
 return 'Olá! '+opening+'Quem cuida da operação comercial ou do acompanhamento de propostas na empresa? '+
  (draftQuestions[data.question]||draftQuestions.diagnostico)+'\n\nAnderson | AM Consultoria';
}
function draftBody(data){
 return (data.draft||'').split(/\n\nSe preferirem não receber contatos comerciais da AM Consultoria, solicitem o descadastro em |\n\nSe preferirem não receber contatos da AM Consultoria, solicitem o descadastro em /)[0];
}

function existingContacts(skip=''){
 const domains=new Set();
 const names=new Set(all('SELECT name FROM projects').map(row=>companyKey(row.name)));
 const cnpjs=new Set(all("SELECT json_extract(data,'$.cnpj') AS cnpj FROM records WHERE kind='companyProfile'").map(row=>cnpjRoot(row.cnpj)).filter(Boolean));
 for(const row of all("SELECT json_extract(data,'$.company') AS company,json_extract(data,'$.email') AS email FROM leads l JOIN crm_lead_pipeline p ON p.lead_id=l.id WHERE p.workspace_id=?",defaultWorkspace)){
  names.add(companyKey(row.company));
  const domain=String(row.email??'').split('@')[1]?.toLowerCase();
  if(domain&&!ignoredDomains.test(domain))domains.add(domain);
 }
 for(const row of all("SELECT domain,company_key,json_extract(data,'$.cnpj') AS cnpj FROM outbound_prospects WHERE id<>?",skip)){
  domains.add(row.domain);
  names.add(row.company_key);
  const root=cnpjRoot(row.cnpj);
  if(root)cnpjs.add(root);
 }
 return {domains,names,cnpjs};
}
function saveProspects(prospects){
 return tx(()=>{
  const day=today();
  const existing=existingContacts();
  const used=leadUsage(day);
  const added=[];
  for(const prospect of prospects){
   if(used+added.length>=leadLimit())break;
   const key=companyKey(prospect.name);
   const root=cnpjRoot(prospect.cnpj);
   if(!key||existing.names.has(key)||existing.domains.has(prospect.domain)||(root&&existing.cnpjs.has(root)))continue;
   const id=randomUUID();
   const draft=draftBody(prospect)||draftFor(prospect);
   run('INSERT INTO outbound_prospects(id,domain,company_key,data,day) VALUES(?,?,?,?,?)',id,prospect.domain,key,JSON.stringify({...prospect,draft}),day);
   existing.names.add(key);
   existing.domains.add(prospect.domain);
   if(root)existing.cnpjs.add(root);
   added.push(id);
  }
  return added;
 });
}

function submittedProspect(body,prior={}){
 const parsed=prospectInput.safeParse(body);
 if(!parsed.success)return null;
 const {name,site,source,email,channelUrl,contactSource,signal,signalSource,signalVerified,region,industry,role,nextAction,hypothesis,fact,matchReason,justification,draft}=parsed.data;
 const cnpj=prior.cnpj||normalizeCnpj(parsed.data.cnpj);
 const siteDomain=domainOf(site),sourceDomain=domainOf(source),emailDomain=email.split('@')[1]?.toLowerCase();
 if(siteDomain&&ignoredDomains.test(siteDomain))return null;
 const domain=siteDomain||emailDomain||(sourceDomain&&!ignoredDomains.test(sourceDomain)?sourceDomain:'');
 if(emailDomain&&(ignoredDomains.test(emailDomain)||(siteDomain&&siteDomain!==emailDomain)))return null;
 if((email||channelUrl)&&!contactSource&&!source)return null;
 if(signalVerified&&(!signal||!signalSource))return null;
 const title=name||domain;
 if(!companyKey(title))return null;
 return {
  ...prior,name:title,domain:domain||(cnpj?'cnpj:'+cnpjRoot(cnpj):'manual:'+companyKey(title)),cnpj,industry,region,site,email,channelUrl,fit:undefined,
  discoverySource:source,contactSource:email||channelUrl?contactSource||source:'',
  signal:signal||fact,signalSource:signalSource||(fact?source:''),signalVerified:Boolean(signalVerified),
  matchReason:matchReason||justification,hypothesis,role,nextAction,draft:draftBody({draft}),
  fitSegment:prior.industry===industry?prior.fitSegment:Boolean(industry&&prior.targetSegment&&companyKey(industry)===companyKey(prior.targetSegment)),
  fitCity:prior.region===region?prior.fitCity:Boolean(region&&prior.targetRegion&&companyKey(region)===companyKey(prior.targetRegion)),
 };
}

export function outbound(app){
 app.get(optOut+':id',optOutLimit,(req,res)=>{
  const row=get('SELECT opted_out FROM outbound_prospects WHERE id=?',req.params.id);
  if(!row)return res.sendStatus(404);
  const body=row.opted_out?'<p>Seu descadastro já está registrado.</p>':res.locals.form(optOut+req.params.id,button('Confirmar descadastro'));
  res.locals.page('Descadastro comercial',`<section><div class="wrap narrow"><h1>Descadastro comercial</h1>${body}</div></section>`);
 });
 app.post(optOut+':id',optOutLimit,(req,res)=>{
  const found=tx(()=>{
   const target=get('SELECT opted_out,data FROM outbound_prospects WHERE id=?',req.params.id);
   if(!target)return false;
   if(target.opted_out)return true;
   cancelOutboundCadence(req.params.id,JSON.parse(target.data).email);
   run(`UPDATE outbound_prospects SET opted_out=1,followup_day=NULL,revision=revision+1,
   data=json_remove(data,'$.email','$.draft','$.contactSource','$.channelUrl','$.evidence','$.signal','$.fact','$.signalVerified')
   WHERE id=? AND opted_out=0`,req.params.id);
   return true;
  });
  if(!found)return res.sendStatus(404);
  res.locals.go(optOut+req.params.id);
 });
}

export function outboundAdmin(app){
 const coverage=catalogCoverage();
 const selectedRoute=(suffix,handler)=>app.post(path+'/:id/'+suffix,(req,res)=>{
  const row=parseRow(openProspect(req.params.id));
  if(!row)return res.sendStatus(404);
  return handler(req,res,row,message=>res.locals.go(detailUrl(row.id),message));
 });
 app.get(path,(req,res)=>{
  const day=today();
  const prefill=req.session.outboundCompany||{};
  delete req.session.outboundCompany;
  const items=all(`SELECT p.*,c.status AS cadence_status FROM outbound_prospects p LEFT JOIN outbound_cadences c ON c.prospect_id=p.id
   ORDER BY p.day DESC,p.rowid DESC LIMIT 100`).map(parseRow);
  const selected=typeof req.query.empresa==='string'?parseRow(get('SELECT * FROM outbound_prospects WHERE id=?',req.query.empresa)):null;
  const history=selected&&!selected.opted_out?all('SELECT day,channel,outcome FROM outbound_contacts WHERE prospect_id=? ORDER BY day DESC,rowid DESC LIMIT 30',selected.id):[];
  const queue=all(`SELECT * FROM outbound_prospects p WHERE opted_out=0 AND (followup_day IS NOT NULL OR (
   NOT EXISTS(SELECT 1 FROM outbound_cadences a WHERE a.prospect_id=p.id) AND
   approved_day IS NOT NULL AND (coalesce(json_extract(data,'$.email'),'')<>'' OR coalesce(json_extract(data,'$.channelUrl'),'')<>'')
   AND NOT EXISTS(SELECT 1 FROM outbound_contacts c WHERE c.prospect_id=p.id)))`).map(parseRow);
  const stats=get(`SELECT count(CASE WHEN id NOT LIKE 'reply:%' THEN 1 END) AS contacts,count(CASE WHEN outcome IN ('respondeu','diagnostico','sem_interesse') THEN 1 END) AS replies,
   count(CASE WHEN outcome='diagnostico' THEN 1 END) AS diagnoses FROM outbound_contacts WHERE day=?`,day);
  res.locals.page('Prospecção ativa',renderOutbound(res,{path,prefill,items,selected,history,queue,stats,day,delivery:selected&&!selected.opted_out?cadencePanel(selected.id):null,
   filters:req.session.outboundFilters||{},searchStatus:req.session.outboundLastSearch,coverage,
   available:Boolean(coverage||searchConfigured()),webSearch:searchConfigured(),ai:aiConfigured(),leadsLeft:Math.max(0,leadLimit()-leadUsage(day)),
   approvalsLeft:Math.max(0,approvalLimit()-approvalUsage(day)),draftBody,consentFooter,detailUrl,entry:randomUUID()}));
 });
 app.get(path+'/:id/status-cadencia',(req,res)=>{
  if(!openProspect(req.params.id))return res.sendStatus(404);
  return res.type('html').send(cadenceStatus(res,path+'/'+encodeURIComponent(req.params.id),cadencePanel(req.params.id)));
 });
 app.post(path+'/cnpj',cnpjLimit,async(req,res)=>{
  const raw=typeof req.body.cnpj==='string'?req.body.cnpj.trim().slice(0,300):'';
  const found=await lookupCnpj(raw);
  req.session.outboundCompany=found.status==='found'?{...found,cnpj:raw,region:found.location}:{cnpj:raw};
  return res.locals.go(path+'#cadastro-prospeccao',found.status==='found'?'Dados preenchidos. Confira a empresa e informe o canal comercial quando disponível.':cnpjMessages[found.status]);
 });
 app.post(path+'/cadastrar',(req,res)=>{
  const filters=req.session.outboundFilters;
  const prospect=submittedProspect(req.body,{targetSegment:filters?.segment,targetRegion:filters?.region});
  if(!prospect)return res.locals.go(path+'#cadastro-prospeccao','Informe a empresa ou uma fonte identificável. Confira o canal publicado, a fonte e os campos preenchidos.');
  const [id]=saveProspects([prospect]);
  if(!id)return res.locals.go(path+'#cadastro-prospeccao','O limite diário foi atingido ou a empresa já consta na base ou na lista de descadastro.');
  return res.locals.go(detailUrl(id),'Empresa cadastrada. Confira a ficha ou solicite a qualificação com IA.');
 });
 app.post(path,searchLimit,async(req,res)=>{
  const parsed=profile.safeParse(req.body);
  if(!parsed.success)return res.locals.go(path,'Preencha segmento e cidade/UF, com até 100 caracteres cada.');
  req.session.outboundFilters=parsed.data;
  delete req.session.outboundLastSearch;
  if(!coverage&&!searchConfigured())return res.locals.go(path+'#cadastro-prospeccao','Busca automática indisponível. Cadastre uma empresa ou informe o endereço da fonte.');
  const available=leadLimit()-leadUsage(today());
  if(available<=0)return res.locals.go(path,'O limite diário de novas empresas foi atingido.');
  try{
   const count=Math.min(available,8);
   const existing=existingContacts();
   const fromCatalog=discoverCnpj(parsed.data,count,existing);
   if(!fromCatalog&&!searchConfigured())return res.locals.go(path+'#cadastro-prospeccao','Este segmento e cidade ainda estão fora da base carregada. Confira a cobertura ou cadastre a empresa manualmente.');
   const {prospects,found,source,month}=fromCatalog||await discover(parsed.data,count,existing);
   const prepared=fromCatalog?{prospects,ai:false}:await qualify(prospects);
   const ids=saveProspects(prepared.prospects);
   req.session.outboundLastSearch={found,added:ids.length,ids,source,month,aiUnavailable:!fromCatalog&&ids.length>0&&!prepared.ai};
   if(fromCatalog)return res.locals.go(path+'#resultados');
   return res.locals.go(ids.length?detailUrl(ids[0]):path+'#resultados',ids.length?'Busca concluída. Confira as fichas antes de aprovar.':'Busca concluída sem novas empresas para cadastrar.');
  }catch{
   return res.locals.go(path+'#cadastro-prospeccao','A busca automática está indisponível. Cadastre uma empresa ou informe o endereço da fonte.');
  }
 });
 selectedRoute('canal-publicado',(req,res,row,go)=>{
  const channel=suggestedCnpjContact(row.data.cnpj);
  if(!channel||row.data.email||row.data.channelUrl)return go('Confira o canal comercial na ficha.');
  const draft=typeof req.body.draft==='string'?req.body.draft.trim():draftBody(row.data);
  if(draft.length>1500)return go('O rascunho pode ter até 1.500 caracteres.');
  if(req.body.revision!==undefined&&String(row.revision)!==req.body.revision)return go('A ficha mudou. Confira o canal e o rascunho atuais.');
  const changed=run('UPDATE outbound_prospects SET data=?,approved_day=NULL,revision=revision+1 WHERE id=? AND revision=? AND opted_out=0',
   JSON.stringify({...row.data,channelUrl:channel,contactSource:channel,draft:draft||draftBody(row.data)}),row.id,row.revision).changes;
  return go(changed?'Canal comercial salvo. Agora você pode revisar e aprovar o rascunho.':'A ficha mudou. Confira o canal atual.');
 });
 selectedRoute('editar',(req,res,row,go)=>{
  const fields=submittedProspect(req.body,row.data);
  if(!fields)return go('Confira os dados. A hipótese deve ser uma pergunta e o sinal confirmado precisa de uma fonte.');
  if(String(row.revision)!==req.body.revision)return go('A ficha mudou em outra aba. Confira a versão atual e salve novamente.');
  const campaign=cadenceFor(row.id);
  if(campaign&&['pending','active','paused'].includes(campaign.status)&&
   (fields.email!==(row.data.email||'')||fields.channelUrl!==(row.data.channelUrl||'')))return go('Encerre a cadência atual antes de trocar o destinatário ou o canal.');
  const revised=tx(()=>{
   const existing=existingContacts(row.id);
   if(existing.domains.has(fields.domain)||existing.names.has(companyKey(fields.name)))return false;
   const draft=fields.draft||draftBody(row.data)||draftFor(fields);
   if(draft!==draftBody(row.data)&&!changeQueuedDraft(row.id,draft))return false;
   const keepsApproval=draft===draftBody(row.data)&&fields.email===(row.data.email||'')&&fields.channelUrl===(row.data.channelUrl||'');
   return run(`UPDATE outbound_prospects SET data=?,domain=?,company_key=?,approved_day=?,revision=revision+1
    WHERE id=? AND revision=? AND opted_out=0`,JSON.stringify({...fields,draft}),
    fields.domain,companyKey(fields.name),keepsApproval?row.approved_day:null,row.id,row.revision).changes;
  });
  return go(revised?'Ficha salva.':'A ficha não foi salva. Confira se a empresa já existe ou se a ficha foi atualizada.');
 });
 selectedRoute('canal',(req,res,row,go)=>{
  if(String(row.revision)!==req.body.revision)return go('A ficha mudou. Confira o canal atual.');
  if(cadenceFor(row.id))return go('Confira o canal no histórico da cadência.');
  const parsed=prospectInput.pick({email:true,channelUrl:true,contactSource:true,draft:true}).safeParse(req.body);
  if(!parsed.success)return go('Confira o rascunho, o e-mail corporativo e os endereços informados.');
  const {email,channelUrl,contactSource,draft}=parsed.data;
  const domain=email.split('@')[1]?.toLowerCase(),site=domainOf(row.data.site);
  if((!email&&!channelUrl)||!contactSource||domain&&(ignoredDomains.test(domain)||(site&&site!==domain)))
   return go('Informe um canal comercial da empresa e a página onde ele foi publicado.');
  run('UPDATE outbound_prospects SET data=?,approved_day=NULL,revision=revision+1 WHERE id=? AND revision=? AND opted_out=0',
   JSON.stringify({...row.data,email,channelUrl,contactSource,draft:draft||draftBody(row.data)}),row.id,row.revision);
  return go('Canal comercial e rascunho salvos.');
 });
 selectedRoute('rascunho',(req,res,row,go)=>{
  const draft=typeof req.body.draft==='string'?req.body.draft.trim():'';
  if(!draft||draft.length>1500)return go('Informe um rascunho de até 1.500 caracteres.');
  if(String(row.revision)!==req.body.revision)return go('A ficha mudou. Confira a versão atual.');
  const saved=tx(()=>{
   if(get('SELECT revision FROM outbound_prospects WHERE id=? AND opted_out=0',row.id)?.revision!==row.revision)return false;
   if(!changeQueuedDraft(row.id,draft))return false;
   return run('UPDATE outbound_prospects SET data=?,approved_day=?,revision=revision+1 WHERE id=? AND revision=? AND opted_out=0',
    JSON.stringify({...row.data,draft}),draft===draftBody(row.data)?row.approved_day:null,row.id,row.revision).changes;
  });
  return go(saved?'Rascunho salvo.':'A mensagem em processamento mantém o texto revisado antes do envio.');
 });
 selectedRoute('iniciar-cadencia',(req,res,row,go)=>{
  const body=req.body;
  const schedule=parseCadenceSchedule(body);
  const draft=typeof body.draft==='string'?body.draft.trim():'';
  const consent=typeof body.consent==='string'?body.consent.trim():'';
  if(!schedule)return go('Informe dois prazos crescentes entre 1 e 30 dias úteis e um horário entre 9h e 17h.');
  if(!draft||draft.length>1500)return go('Informe um rascunho de até 1.500 caracteres.');
  if(!['email','manual'].includes(body.mode)||consent.length>500)return go('Confira o canal e a autorização.');
  if(body.mode==='manual'&&(body.confirmed!=='yes'||(!row.data.email&&!Object.hasOwn(channels,body.channel))))
   return go('Confirme o envio manual e selecione o canal usado.');
  return go(startCadence(row.id,{draft,consent,schedule,mode:body.mode,channel:body.channel,revision:body.revision,actor:req.user.email},(current,day)=>{
   if(current.approved_day&&draft===draftBody(JSON.parse(current.data)))return true;
   if(approvalUsage(day)>=approvalLimit())return false;
   run('UPDATE outbound_prospects SET approved_day=? WHERE id=?',day,current.id);
   run('INSERT INTO outbound_approvals(prospect_id,day,revision) VALUES (?,?,?) ON CONFLICT DO NOTHING',current.id,day,current.revision);
   return true;
  }));
 });
 selectedRoute('cadencia',(req,res,row,go)=>go(cadenceAction(row.id,req.body.action,req.user.email)));
 app.post(path+'/:id/qualificar',qualifyLimit,async(req,res)=>{
  const row=parseRow(openProspect(req.params.id));
  if(!row)return res.sendStatus(404);
  const go=message=>res.locals.go(detailUrl(row.id),message);
  if(String(row.revision)!==req.body.revision)return go('A ficha mudou em outra aba. Confira a versão atual.');
  if(['pending','active','paused'].includes(cadenceFor(row.id)?.status))return go('A cadência atual usa o histórico das mensagens confirmadas.');
  const result=await qualify([row.data]);
  if(!result.ai)return go('A IA está indisponível. Você pode preencher a ficha e o rascunho manualmente.');
  const data=result.prospects[0];
  const draft=draftFor(data);
  const changed=run('UPDATE outbound_prospects SET data=?,approved_day=?,revision=revision+1 WHERE id=? AND revision=? AND opted_out=0',
   JSON.stringify({...data,draft}),draft===draftBody(row.data)?row.approved_day:null,row.id,row.revision).changes;
  return go(changed?'Sugestões geradas. Revise a ficha e o rascunho.':'A ficha mudou durante a qualificação. Confira a versão atual.');
 });
 selectedRoute('aprovar',(req,res,row,go)=>{
  if(String(row.revision)!==req.body.revision)return go('A ficha mudou. Revise o rascunho atual antes de aprovar.');
  if(!row.data.draft||!(row.data.email||row.data.channelUrl))return go('Preencha um rascunho e um canal comercial publicado para aprovar.');
  const result=tx(()=>{
   const day=today();
   if(approvalUsage(day)>=approvalLimit())return 'Limite diário de aprovações atingido.';
   const changed=run('UPDATE outbound_prospects SET approved_day=? WHERE id=? AND revision=? AND approved_day IS NULL AND opted_out=0',day,row.id,row.revision);
   if(!changed.changes)return 'O rascunho já foi aprovado ou não está disponível.';
   run('INSERT INTO outbound_approvals(prospect_id,day,revision) VALUES (?,?,?)',row.id,day,row.revision);
   return 'Rascunho aprovado para envio manual.';
  });
  return go(result);
 });
 selectedRoute('retorno',(req,res,row,go)=>{
  if(cadenceFor(row.id))return go('Use os controles da cadência para acompanhar o próximo retorno.');
  const day=req.body.day;
  if(typeof day!=='string'||!dateOK(day)||day<today())return go('Informe uma data de retorno a partir de hoje.');
  const changed=run('UPDATE outbound_prospects SET followup_day=? WHERE id=? AND opted_out=0',day,row.id).changes;
  return go(changed?'Retorno agendado.':'A empresa está indisponível.');
 });
 selectedRoute('contato',(req,res,row,go)=>{
  const parsed=contactInput.safeParse(req.body);
  if(!parsed.success||parsed.data.day>today())return go('Informe uma data válida, o canal e o resultado do contato.');
  const {entry,day,channel,outcome}=parsed.data;
  const inserted=tx(()=>{
   if(!openProspect(row.id))return false;
   if(!run('INSERT INTO outbound_contacts(id,prospect_id,day,channel,outcome,actor) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',
    entry,row.id,day,channel,outcome,req.user.email).changes)return false;
   run('UPDATE outbound_prospects SET followup_day=NULL WHERE id=? AND followup_day<=?',row.id,day);
   if(outcome!=='sem_resposta')markOutboundResponse(row.id);
   return true;
  });
  return go(inserted?'Contato registrado.':'Este contato já foi registrado ou a empresa está indisponível.');
 });
}
