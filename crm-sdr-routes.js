import {randomUUID} from 'node:crypto';
import helmet from 'helmet';
import {z} from 'zod';
import {get,all,run,tx} from './db.js';
import {hash,password,same,secret} from './auth.js';
import {canWrite,leadFor,manager,kanbanUrl} from './crm-lead-data.js';
import {installSdrTemplate,readSdrSettings,sdrStages,settingsSchema,seedSdrTemplate} from './crm-sdr-settings.js';
import {drainSdr,ingestSdrMessage,setSdrMode,sendSdrManual,grantTemplateConsent,completeSdrTask,confirmSdrIdentity,recordTrustedSdrEvent} from './crm-sdr.js';
import {localReady,metaMessages,verifyMeta,seal,unseal,scopedKey,waConfig,igConfig,publicBase,tokenFor,exchangeWhatsApp,exchangeInstagram} from './crm-sdr-meta.js';
import {localGateway,openwaId,openwaMessages,verifyOpenwa,openwaGateway,verifyOpenwaSession} from './crm-sdr-openwa.js';
import {sdrUrl,sdrHome,sdrSettingsPage,sdrMetricsPage,sdrMetricsLimit} from './crm-sdr-view.js';

const path='/admin/crm/sdr';
const platformAdmin=req=>!req.user.crmScoped&&req.user.email===process.env.ADMIN_EMAIL?.trim().toLowerCase();
const webhookScope=channel=>scopedKey(channel.workspace_id,'openwa-webhook',channel.external_id);
export const channelFor=(platform,account)=>get('SELECT * FROM crm_sdr_channels WHERE platform=? AND external_id=? AND enabled=1 AND mode=\'live\'',platform,account);

export function sdrWebhooks(app,express){
 const raw=express.raw({type:'application/json',limit:'256kb',inflate:false});
 for(const platform of ['whatsapp','instagram']){
  const url='/webhooks/sdr/'+platform;
  app.get(url,(req,res)=>{
   const token=platform==='instagram'?process.env.META_INSTAGRAM_VERIFY_TOKEN:process.env.META_WHATSAPP_VERIFY_TOKEN;
   const q=req.query;
   if(!token||q['hub.mode']!=='subscribe'||typeof q['hub.verify_token']!=='string'||!same(q['hub.verify_token'],token)||
      typeof q['hub.challenge']!=='string'||!/^[-_A-Za-z0-9]{1,200}$/.test(q['hub.challenge']))return res.sendStatus(403);
   res.type('text').send(q['hub.challenge']);
  });
  app.post(url,raw,(req,res)=>{
   if(!verifyMeta(platform,req.body,req.get('x-hub-signature-256')))return res.sendStatus(401);
   let data;
   try{data=JSON.parse(req.body);}catch{return res.sendStatus(400);}
   for(const event of metaMessages(platform,data)){
    const channel=channelFor(platform,event.account);
    if(channel)ingestSdrMessage(channel,event);
   }
   res.sendStatus(200);
  });
 }
 app.post('/webhooks/sdr/openwa',raw,(req,res)=>{
  let data;
  try{data=JSON.parse(req.body);}catch{return res.sendStatus(400);}
  const channel=openwaId(data?.sessionId)&&channelFor('openwa',data.sessionId);
  let token;
  try{if(channel?.webhook_secret)token=unseal(channel.webhook_secret,webhookScope(channel));}catch{return res.sendStatus(503);}
  if(!verifyOpenwa(req.body,req.get('x-openwa-signature'),token))return res.sendStatus(401);
  for(const event of openwaMessages(data))ingestSdrMessage(channel,event);
  res.sendStatus(200);
 });
}
const workspace=req=>req.crmWorkspace.id;
const goSettings=(req,res,message)=>res.locals.go(sdrUrl(workspace(req),'configuracao'),message);
const leadGo=(req,res,message)=>{
 const settings=readSdrSettings(workspace(req));
 req.session.kanbanNotice=message;
 const q=req.query;
 const back=q.caixa==='1'?{caixa:'1',canal:trim(q.canal,30),buscaCaixa:trim(q.buscaCaixa,120),pagina:trim(q.pagina,20)}:{};
 return res.locals.go(kanbanUrl({workspace:workspace(req),pipeline:settings?.pipeline,lead:req.params.lead,...back}));
};
const onlyManagers=(req,res,next)=>manager(req.crmWorkspace.role)?next():res.sendStatus(403);
const trim=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
function reserveChannel(id,record,mode='live'){
 const existing=get('SELECT * FROM crm_sdr_channels WHERE platform=? AND external_id=?',record.platform,record.external);
 if(existing){
  if(existing.workspace_id!==id||existing.mode!==mode)throw Error('Canal já reservado.');
  return existing;
 }
 return get(`INSERT INTO crm_sdr_channels (id,workspace_id,platform,external_id,business_id,label,mode,enabled)
  VALUES (?,?,?,?,?,?,?,0) RETURNING *`,randomUUID(),id,record.platform,record.external,record.business??null,record.label,mode);
}
function saveChannel(id,record,hook,connection=null){
 const channel=reserveChannel(id,record);
 const encrypted=seal(record.token,scopedKey(id,record.platform,record.external),record.local);
 run(`UPDATE crm_sdr_channels SET label=?,business_id=?,secret=?,webhook_secret=?,enabled=1,connection_state=?,checked_at=? WHERE workspace_id=? AND id=?`,
  record.label,record.business??null,encrypted,hook?seal(hook,webhookScope(channel),record.local):null,connection,connection?Date.now():null,id,channel.id);
}
const stageInput=z.array(z.object({id:z.string().regex(/^[a-z0-9_-]{1,80}$/),name:z.string().trim().min(1).max(70)})).min(1).max(25);
function updateSettings(id,body){
 try{
  const name=z.string().trim().min(1).max(100).optional().parse(body.workspaceName);
  const zone=z.string().max(80).optional().parse(body.timezone);
  if(zone!==undefined)new Intl.DateTimeFormat('en',{timeZone:zone});
  const settings=settingsSchema.parse(JSON.parse(body.settings));
  const stages=stageInput.parse(JSON.parse(body.stages));
  if(settings.inside?.enabled&&settings.auto&&((!settings.inside.thirdMinutes&&!settings.inside.thirdDays)||!settings.rules.qualified||!settings.owner))return 'Defina intervalo da terceira ligação, etapa MQL e responsável.';
  return tx(()=>{
   const previous=readSdrSettings(id);
   if(!previous||String(previous.version)!==body.version)return 'A configuração mudou. Reabra a página.';
   const current=sdrStages(id,previous.pipeline);
   const stageIds=new Set(stages.map(s=>s.id));
   if(stageIds.size!==stages.length||current.some(s=>!stageIds.has(s.id)))return 'Preserve todas as etapas atuais e use identificadores únicos.';
   if(settings.inside?.rules.some(r=>r.stage&&!stageIds.has(r.stage)))return 'Selecione uma etapa válida para a automação.';
   const kinds=new Map(stages.map(s=>[s.id,current.find(c=>c.id===s.id)?.kind||'open']));
   if(kinds.get(settings.entry)!=='open')return 'Selecione uma etapa aberta para receber novos leads.';
   for(const [event,to] of [...Object.entries(settings.rules),...Object.entries(settings.trusted)]){
    if(to&&kinds.get(to)!==(event==='won'?'won':event==='lost'?'lost':'open'))return 'Selecione uma etapa válida para cada evento.';
   }
   if(settings.owner&&!get("SELECT 1 FROM crm_memberships WHERE workspace_id=? AND user_email=? AND active=1 AND role IN ('owner','admin','sales')",id,settings.owner))
    return 'Selecione um responsável ativo.';
   run('UPDATE crm_pipeline_stages SET position=position+1000 WHERE workspace_id=? AND pipeline_id=? AND archived_at IS NULL',id,previous.pipeline);
   for(const [position,stage] of stages.entries()){
    run(`INSERT INTO crm_pipeline_stages (workspace_id,pipeline_id,id,name,kind,position) VALUES (?,?,?,?,?,?)
     ON CONFLICT(workspace_id,pipeline_id,id) DO UPDATE SET name=excluded.name,position=excluded.position`,
    id,previous.pipeline,stage.id,stage.name,kinds.get(stage.id),position);
   }
   if(zone&&name)run('UPDATE crm_workspaces SET timezone=?,name=? WHERE id=?',zone,name,id);
   if(previous.inside?.mqlOnWin&&settings.inside?.enabled&&settings.inside.mqlOnWin===false&&!Object.hasOwn(JSON.parse(body.settings).inside,'mqlOnWin'))
    throw Error('Atualize a página de configuração.');
   if(previous.inside?.enabled&&(!settings.inside?.enabled||!settings.auto))
    run("UPDATE crm_sdr_tasks SET completed_at=?,title=title||' · Cancelada' WHERE workspace_id=? AND completed_at IS NULL AND (dedup_key LIKE 'call:%' OR dedup_key='opening' OR dedup_key LIKE 'rule:%')",Date.now(),id);
   run('UPDATE crm_sdr_settings SET data=?,version=version+1 WHERE workspace_id=?',JSON.stringify(settings),id);
   return 'Configuração do SDR salva.';
  });
 }catch(error){
  if(error instanceof z.ZodError&&error.issues[0]?.path?.[0]==='inside')return 'Revise os dados de Inside Sales. Use um agente por canal, até 20 regras e um ID numérico para o vídeo.';
  return 'Revise horários, perguntas, nome da empresa e etapas.';
 }
}
async function provision(req,res,newWorkspace){
 const email=z.string().trim().toLowerCase().email().max(254).safeParse(req.body.email);
 const name=trim(req.body.company,100);
 const role=newWorkspace?'owner':req.body.role;
 if(!email.success||newWorkspace&&!name||!['owner','admin','sales','reader'].includes(role)||!newWorkspace&&role==='owner')
  return goSettings(req,res,'Informe os dados do usuário e o perfil de acesso.');
 const value=secret(),encoded=await password(secret());
 const id=newWorkspace?randomUUID():workspace(req);
 const created=tx(()=>{
  if(!newWorkspace&&!manager(get('SELECT role FROM crm_memberships WHERE workspace_id=? AND user_email=? AND active=1',id,req.user.email)?.role))return false;
  if(get('SELECT 1 FROM users WHERE email=?',email.data))return false;
  if(newWorkspace){
   run('INSERT INTO crm_workspaces (id,name) VALUES (?,?)',id,name);
   run("INSERT INTO crm_memberships VALUES (?,?,'admin',1)",id,req.user.email);
  }
  run('INSERT INTO users VALUES(?,?,NULL)',email.data,encoded);
  run('INSERT INTO crm_scoped_users VALUES(?)',email.data);
  run('INSERT INTO crm_memberships VALUES (?,?,?,1)',id,email.data,role);
  run("INSERT INTO tokens VALUES (?,?,NULL,'reset',?)",hash(value),email.data,Date.now()+72*3600000);
  if(newWorkspace)seedSdrTemplate(id,req.body.model==='inside');
  return true;
 });
 if(!created)return goSettings(req,res,'Não foi possível criar o acesso com esse e-mail.');
 req.session.sdrInvite={workspace:id,url:new URL('/senha/'+value,publicBase()).href};
 return res.locals.go(sdrUrl(id,'configuracao'),'Usuário cadastrado. Copie o link individual para definir a senha.');
}
const demoEnabled=()=>process.env.SDR_DEMO==='1'&&process.env.NODE_ENV!=='production';
const readyWa=()=>Boolean(waConfig().app&&waConfig().config&&process.env.META_APP_SECRET);
const readyIg=()=>Boolean(process.env.META_INSTAGRAM_APP_ID&&process.env.META_INSTAGRAM_APP_SECRET&&process.env.META_INSTAGRAM_VERIFY_TOKEN&&
 /^[a-f0-9]{64}$/i.test(process.env.SDR_TOKEN_KEY||process.env.META_TOKEN_KEY||''));
const connectCsp=helmet.contentSecurityPolicy({directives:{
 imgSrc:["'self'","data:"],scriptSrc:["'self'",'https://connect.facebook.net'],frameSrc:['https://www.facebook.com','https://web.facebook.com'],
 connectSrc:["'self'",'https://www.facebook.com','https://graph.facebook.com','https://connect.facebook.net']
}});

export function sdrRoutes(app){
 app.get(path,(req,res)=>sdrHome(req,res,readSdrSettings(workspace(req)),demoEnabled()));
 app.get(path+'/indicadores',onlyManagers,(req,res)=>sdrMetricsPage(req,res,readSdrSettings(workspace(req))));
 app.post(path+'/indicadores',onlyManagers,sdrMetricsLimit,(req,res)=>sdrMetricsPage(req,res,readSdrSettings(workspace(req)),true));
 app.get(path+'/configuracao',onlyManagers,(req,res)=>{
  const id=workspace(req),settings=readSdrSettings(id),invite=req.session.sdrInvite;
  if(invite?.workspace===id)delete req.session.sdrInvite;
  const wa=!invite&&readyWa()?waConfig():null;
  if(wa){
   req.session.sdrWa={workspace:id,nonce:secret(),expires:Date.now()+15*60000};
   res.set('Cross-Origin-Opener-Policy','same-origin-allow-popups');
   connectCsp(req,res,()=>{});
  }
  sdrSettingsPage(req,res,{settings,wa,nonce:req.session.sdrWa?.nonce,ig:readyIg(),openwa:Boolean(openwaGateway()),local:localReady(),
   canProvision:platformAdmin(req),invite:invite?.workspace===id?invite.url:null});
 });
 app.post(path+'/instalar',onlyManagers,(req,res)=>{
  installSdrTemplate(workspace(req),req.body.model==='inside');
  return goSettings(req,res,'Funil comercial disponível.');
 });
 app.post(path+'/salvar',onlyManagers,(req,res)=>goSettings(req,res,updateSettings(workspace(req),req.body)));
 app.post(path+'/openwa',onlyManagers,async(req,res)=>{
  let external=req.body.session,token=trim(req.body.token,512),hook=trim(req.body.webhook,512);
  const local=Object.hasOwn(req.body,'pairing');
  if(local){
   const parsed=z.object({workspace:z.literal(workspace(req)),gateway:z.string().refine(localGateway),id:z.string().uuid(),
    token:z.string().regex(/^owa_k1_[a-f0-9]{64}$/),secret:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
   let data;
   try{data=parsed.parse(JSON.parse(req.body.pairing));}catch{return goSettings(req,res,'Código inválido ou de outra empresa.');}
   if(!localReady())return goSettings(req,res,'Configuração local indisponível.');
   external=data.id;
   hook=data.secret;
   token='local1:'+JSON.stringify({gateway:data.gateway,token:data.token});
  }else if(token.startsWith('local1:'))return res.sendStatus(400);
  if(!readSdrSettings(workspace(req))||(!local&&!openwaGateway())||!openwaId(external)||token.length<16||hook.length<32)
   return goSettings(req,res,'Confira o gateway, o ID da sessão e os segredos do OpenWA.');
  try{
   const connection=await verifyOpenwaSession(external,token);
   if(!connection||local&&connection!=='connected')return goSettings(req,res,'O gateway não confirmou a sessão para essa chave de API.');
   tx(()=>{
    const role=get('SELECT role FROM crm_memberships WHERE workspace_id=? AND user_email=? AND active=1',workspace(req),req.user.email)?.role;
    if(!manager(role))throw Error('Acesso alterado.');
    saveChannel(workspace(req),{external,token,local,platform:'openwa',label:trim(req.body.label,80)||'WhatsApp via OpenWA'},hook,connection);
   });
   return goSettings(req,res,connection==='connected'?'Sessão conectada. Envie uma mensagem de teste pelo WhatsApp.':
    'Canal salvo. Vincule o número no OpenWA e use Verificar sessão.');
  }catch{return goSettings(req,res,'Não foi possível salvar o canal. Confira o ID da sessão e a configuração do servidor.');}
 });
 app.post(path+'/whatsapp',onlyManagers,async(req,res)=>{
  const state=req.session.sdrWa,id=workspace(req);
  delete req.session.sdrWa;
  if(!readSdrSettings(id)||!readyWa()||state?.workspace!==id||state.expires<Date.now()||
     typeof req.body.nonce!=='string'||!same(req.body.nonce,state.nonce))return goSettings(req,res,'Reabra a configuração para conectar o WhatsApp.');
  try{
   const record=await exchangeWhatsApp(req.body.code,req.body.business,req.body.phone,trim(req.body.pin,6),candidate=>tx(()=>reserveChannel(id,candidate)));
   tx(()=>saveChannel(id,record));
   return goSettings(req,res,'WhatsApp Business conectado.');
  }catch{return goSettings(req,res,'Não foi possível conectar o WhatsApp. Confira as permissões e o número selecionado.');}
 });
 app.post(path+'/instagram',onlyManagers,(req,res)=>{
  if(!readyIg()||!readSdrSettings(workspace(req)))return goSettings(req,res,'Configure o aplicativo Instagram antes de conectar.');
  const state=secret(),{app:clientId,redirect}=igConfig();
  req.session.sdrIg={workspace:workspace(req),state,expires:Date.now()+10*60000};
  const url=new URL('https://www.instagram.com/oauth/authorize');
  url.search=new URLSearchParams({client_id:clientId,redirect_uri:redirect,response_type:'code',state,enable_fb_login:'0',
   scope:'instagram_business_basic,instagram_business_manage_messages'});
  res.redirect(303,url.href);
 });
 app.get(path+'/instagram/callback',async(req,res)=>{
  const state=req.session.sdrIg;
  delete req.session.sdrIg;
  const role=req.crmMemberships.find(m=>m.id===state?.workspace)?.role;
  if(!state||state.expires<Date.now()||!manager(role)||typeof req.query.state!=='string'||!same(req.query.state,state.state))return res.sendStatus(403);
  const target=sdrUrl(state.workspace,'configuracao');
  if(req.query.error)return res.locals.go(target,'Autorização do Instagram cancelada.');
  if(!readyIg())return res.locals.go(target,'A configuração do Instagram no servidor está incompleta.');
  try{
   const record=await exchangeInstagram(req.query.code,candidate=>tx(()=>reserveChannel(state.workspace,candidate)));
   tx(()=>{
    const current=get(`SELECT m.role FROM crm_memberships m JOIN crm_workspaces w ON w.id=m.workspace_id AND w.active=1
     WHERE m.workspace_id=? AND m.user_email=? AND m.active=1`,state.workspace,req.user.email);
    if(!manager(current?.role))throw Error('Acesso alterado.');
    saveChannel(state.workspace,record);
   });
   return res.locals.go(target,'Instagram autorizado. Envie uma mensagem de teste para confirmar o recebimento.');
  }catch{return res.locals.go(target,'Não foi possível conectar o Instagram. Confira a conta profissional e as permissões.');}
 });
 app.post(path+'/canais/:id/verificar',onlyManagers,async(req,res)=>{
  const id=workspace(req);
  const channel=get("SELECT * FROM crm_sdr_channels WHERE workspace_id=? AND id=? AND platform='openwa' AND mode='live' AND secret IS NOT NULL",id,req.params.id);
  if(!channel)return res.sendStatus(404);
  let connection='unavailable';
  try{connection=await verifyOpenwaSession(channel.external_id,tokenFor(channel))||'unavailable';}catch{}
  const updated=run(`UPDATE crm_sdr_channels SET connection_state=?,checked_at=? WHERE workspace_id=? AND id=? AND secret=?
   AND EXISTS (SELECT 1 FROM crm_memberships m WHERE m.workspace_id=? AND m.user_email=? AND m.active=1 AND m.role IN ('owner','admin'))`,
    connection,Date.now(),id,channel.id,channel.secret,id,req.user.email);
  return updated.changes?goSettings(req,res,'Estado da sessão atualizado.'):res.sendStatus(404);
 });
 app.post(path+'/canais/:id',onlyManagers,(req,res)=>{
  const result=run('UPDATE crm_sdr_channels SET enabled=? WHERE workspace_id=? AND id=? AND (secret IS NOT NULL OR mode=\'demo\')',
   req.body.enabled==='1'?1:0,workspace(req),req.params.id);
  return goSettings(req,res,result.changes?'Canal atualizado.':'Canal indisponível.');
 });
 app.post(path+'/demo',onlyManagers,async(req,res)=>{
  const id=workspace(req),platform=req.body.platform;
  if(!demoEnabled()||!readSdrSettings(id)||!['openwa','whatsapp','instagram'].includes(platform))return res.sendStatus(404);
  const text=trim(req.body.text,1000),contact=trim(req.body.contact,40);
  if(!text||!/^\d{5,24}$/.test(contact))return res.locals.go(sdrUrl(id),'Informe uma mensagem e um identificador numérico.');
  const channel=tx(()=>{
   const demo=reserveChannel(id,{platform,external:'demo-'+id,label:'Demonstração'},'demo');
   run('UPDATE crm_sdr_channels SET enabled=1 WHERE id=?',demo.id);
   return demo;
  });
  ingestSdrMessage(channel,{id:randomUUID(),at:Date.now(),contact:platform==='openwa'?contact+'@c.us':contact,
   text,textual:true,name:'Contato '+contact});
  await drainSdr(10,id);
  return res.locals.go(sdrUrl(id),'Mensagem simulada registrada.');
 });
 app.post(path+'/usuario',onlyManagers,(req,res)=>provision(req,res,false));
 app.post(path+'/empresa',(req,res)=>platformAdmin(req)?provision(req,res,true):res.sendStatus(403));
 const actions={
  modo:(id,lead,email,b)=>setSdrMode(id,lead,email,b.mode),
  mensagem:sendSdrManual,
  tarefa:(id,lead,email,b)=>completeSdrTask(id,lead,email,Number(b.task),b.outcome),
  autorizacao:(id,lead,email,b)=>grantTemplateConsent(id,lead,email,b.channel,b.recipient,b.note),
  evento:(id,lead,email,b)=>recordTrustedSdrEvent(id,lead,email,b,b.version),
  identidade:(id,lead,email,b)=>confirmSdrIdentity(id,lead,b.related,email,b.note)
 };
 for(const [key,action] of Object.entries(actions))app.post(path+'/lead/:lead/'+key,async(req,res)=>{
  const lead=leadFor(workspace(req),req.params.lead);
  if(!lead||!canWrite(req.crmWorkspace,lead))return res.sendStatus(404);
  const message=await action(workspace(req),req.params.lead,req.user.email,req.body);
  return leadGo(req,res,message);
 });
}
