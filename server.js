import {publicCampaigns} from "./campaign-routes.js";
import {startPerformance} from './performance-insights.js';
import {startEditorial} from './editorial.js';
import {assetRoute} from './ig-posts.js';
import {startRadar} from './radar.js';
import {grants} from "./marketing-access.js";
import {marketingRoutes} from "./marketing-routes.js";
import {clientPreparation,onboardingReady} from './client-preparation.js';
import {companyIntelligence} from './company-intelligence.js';
import {crmEnabled} from './crm-enabled.js';
import {agencyPath,agencyRoutes} from './agency-routes.js';
import {initializeAgencyCatalog,startAgencyWorker} from './agency-engine.js';
import {manager as crmManager} from './crm-lead-data.js';
import {salesDashboardRoutes} from './sales-dashboard.js';
import {discRoutes,discCompanyHeader} from './disc.js';
import {recognitionRoutes} from './recognition.js';
import {supportRoutes} from './support.js';
import {npsRoutes} from './nps.js';
import {documents,adminDocumentIndex} from './documents.js';
import {adminDashboard} from './admin-dashboard.js';
import {guestVideoRoutes,videoRoomSettings} from './video.js';
import {calendarCallback,calendarRoutes} from './calendar.js';
import express from 'express';
import helmet from 'helmet';
import {rateLimit} from 'express-rate-limit';
import {randomUUID} from 'node:crypto';
import {parseArgs} from 'node:util';
import {z} from 'zod';
import {get,all,run,tx,save,list,enqueue,read} from './db.js';
import {secret,hash,same,password,verify,validPassword,sessions,recoverAdmin} from './auth.js';
import {esc,input,area,button,form,layout,landing,crmDemo,loginView,billInfo,clientSections} from './view.js';
import {institutionalLegal,institutionalPage} from './institutional.js';
import {dateOK} from './method.js';
import {operations} from './operations.js';
import {startWorker} from './worker.js';
import {finance,handleWebhook} from './finance.js';
import {assistant} from './assistant.js';
import {commercialAgent,startCommercialPlans} from './commercial-agent.js';
import {salesChat,salesChatDiagnostics} from './sales-chat.js';
import {outbound,outboundAdmin} from './outbound.js';
import {amGoals} from './am-goals.js';
import {cnpjMessages,normalizeCnpj} from './cnpj-lookup.js';
import {monthlyDeliveries} from './monthly-deliveries.js';
import {crmRoutes,initializeCrm,linkCrmCompany,workspaceAccess} from './crm.js';
import {defaultWorkspace,linkLead} from './crm-lead-data.js';

const app=express();
const base=process.env.APP_URL||process.env.RENDER_EXTERNAL_URL||'http://localhost:3000';
const demo=process.env.DEMO==='1'&&process.env.NODE_ENV!=='production';
if(process.env.TRUST_PROXY==='1') app.set('trust proxy',1);
app.use(helmet({contentSecurityPolicy:{directives:{imgSrc:["'self'","data:"],...(process.env.PILOT_ONLY==='1'?{formAction:["'self'","https://www.facebook.com","https://www.instagram.com"]}:{})}},strictTransportSecurity:process.env.NODE_ENV==='production'?undefined:false}));
assetRoute(app);
app.get('/healthz',(_req,res)=>{
 get('SELECT 1');
 res.set('Cache-Control','no-store').sendStatus(200);
});
app.get('/landing-star90.html',(_req,res)=>res.redirect(301,'/metodo'));
app.get(/^\/metodo\/+$/,(req,res)=>res.redirect(301,'/metodo'+req.originalUrl.slice(req.path.length)));
app.use(express.static('public',{index:false,setHeaders(res,file){
 if(file.endsWith('/marca-01.webp'))res.setHeader('Cache-Control','public, max-age=86400');
}}));
const pilotOnly=process.env.PILOT_ONLY==='1';
if(pilotOnly)app.use((req,res,next)=>{
 res.set('X-Robots-Tag','noindex, nofollow');
 if(req.path==='/')return res.redirect('/entrar');
 if(['/entrar','/sair'].includes(req.path)||req.path.startsWith('/admin/'))return next();
 res.sendStatus(404);
});
const sdrWorker=crmEnabled?(await import('./crm-sdr.js')).startSdrWorker:null;
if(crmEnabled)(await import('./crm-sdr-routes.js')).sdrWebhooks(app,express);
app.use(express.urlencoded({extended:false,limit:'48kb',parameterLimit:180}));
app.post('/webhooks/asaas',express.json({limit:'64kb'}),handleWebhook);
app.post('/webhooks/jaas/settings',express.json({limit:'8kb'}),videoRoomSettings);
app.use('/api/chat-comercial',express.json({limit:'8kb'}));
app.use(sessions());
const userLookup=`EXISTS(SELECT 1 FROM crm_memberships m JOIN crm_workspaces w ON w.id=m.workspace_id
 WHERE m.user_email=u.email AND m.active=1 AND w.active=1 AND m.role IN ('owner','admin')) AS agencyEligible,
 EXISTS(SELECT 1 FROM crm_scoped_users s WHERE s.email=u.email) AS crmScoped
 FROM users u WHERE u.email=?`;
const destination=user=>pilotOnly?'/admin/agentes/marketing?workspace=am-consultoria&company=star90':user.project?'/cliente':user.crmScoped?(crmEnabled?'/admin/crm':agencyPath):'/admin';
app.use((req,res,next)=>{
 res.set('Cache-Control','no-store');
 if(!['/','/metodo'].includes(req.path)&&!(crmEnabled&&req.path==='/demonstracao-crm'))res.set('X-Robots-Tag','noindex, nofollow');
 req.user=req.session.email&&get('SELECT u.email,u.project,'+userLookup,req.session.email);
 // The authenticated document route checks its token after parsing the bounded multipart body.
 const documentUpload=req.is('multipart/form-data')&&(req.path==='/cliente/documentos'||
  /^\/admin\/empresas\/inteligencia\/[^/]+\/importar$/.test(req.path));
 if(req.method==='POST'&&!documentUpload&&(!req.session.csrf||!same(req.body?._csrf,req.session.csrf))) return res.status(403).send('Sessão do formulário expirada. Recarregue a página.');
 req.session.csrf??=secret();
 res.locals.csrf=req.session.csrf;
 res.locals.form=(action,body,cls='panel')=>form(action,body,req.session.csrf,cls);
 // Express trims req.path inside mounted routers. Keep the full page path for navigation.
 const pagePath=req.path;
 res.locals.page=(title,body,opts={})=>{
  const notice=req.session.notice;
  delete req.session.notice;
  res.send(layout(title,body,{user:req.user,marketingEnabled:req.user?.agencyEligible&&grants(req.user.email).length>0,csrf:req.session.csrf,notice,adminPath:pagePath,preview:req.clientPreview,agencyWorkspace:crmManager(req.crmWorkspace?.role)?req.crmWorkspace.id:undefined,...opts}));
 };
 res.locals.go=(url,notice)=>{if(notice)req.session.notice=notice;res.redirect(303,url);};
 next();
});
guestVideoRoutes(app);
salesChat(app);
outbound(app);
const throttle=(limit)=>rateLimit({windowMs:15*60000,limit,message:'Muitas tentativas. Aguarde alguns minutos e tente novamente.'});
publicCampaigns(app,throttle);
app.get('/metodo',(req,res)=>{res.set('Cache-Control','no-store');res.locals.page('Método STAR Comercial',landing(),{publicPage:true});});
if(crmEnabled)app.get('/demonstracao-crm',(req,res)=>res.locals.page('Demonstração do CRM STAR 90',crmDemo(res.locals.csrf,randomUUID()),{publicPage:true}));
const email=z.string().trim().toLowerCase().email().max(254);
const required=z.string().trim().min(1).max(300);
const lead=z.object({id:z.uuid(),name:required,company:required,email,phone:z.string().trim().regex(/^[0-9+(). -]{0,30}$/),challenge:z.string().trim().min(8).max(2000),interesse:z.literal('crm').optional(),website:z.literal('')});
const institutionalLead=lead.extend({
 source:z.literal('institucional'),interesse:z.undefined().optional(),
 phone:lead.shape.phone.refine(value=>/^\d{10,15}$/.test(value.replace(/\D/g,''))),
 segment:z.string().trim().min(2).max(120),privacy:z.literal('on')
});
const diagnosticErrors={
 name:'Informe seu nome.',
 company:'Informe o nome da empresa.',
 segment:'Informe um segmento com pelo menos dois caracteres.',
 phone:'Informe um WhatsApp com DDD, entre 10 e 15 dígitos.',
 email:'Informe um e-mail válido.',
 challenge:'Descreva seu desafio em 8 a 2.000 caracteres.',
 privacy:'Confirme a leitura da Política de privacidade.'
};
const diagnosticReceived='Solicitação recebida. A equipe da AM entrará em contato para informar o valor e os horários disponíveis.';
const diagnosticFailed='Não foi possível confirmar o recebimento. Seus dados foram mantidos. Tente novamente.';
app.post('/contato',throttle(8),(req,res)=>{
 const fromInstitutional=req.body.source==='institucional';
 const wantsJson=fromInstitutional&&req.accepts(['html','json'])==='json';
 const parsed=(fromInstitutional?institutionalLead:lead).safeParse(req.body);
 const diagnosticId=z.uuid().safeParse(req.body.id);
 const diagnosticIssue=(status,errors={},failure='')=>{
  res.status(status);
  if(wantsJson)return res.json({errors,message:failure});
  return res.send(institutionalPage(res.locals.csrf,diagnosticId.success?diagnosticId.data:randomUUID(),{
   showIntro:false,values:req.body,errors,failure
  }));
 };
 if(!parsed.success&&fromInstitutional){
  const errors={};
  for(const issue of parsed.error.issues){
   const field=issue.path[0];
   if(Object.hasOwn(diagnosticErrors,field))errors[field]=diagnosticErrors[field];
  }
  return diagnosticIssue(422,errors,Object.keys(errors).length?'':'Revise os dados e tente novamente.');
 }
 if(!crmEnabled&&req.body.interesse==='crm')return res.sendStatus(404);
 if(!parsed.success&&req.body.interesse==='crm')return res.locals.go('/demonstracao-crm','Confira os dados e descreva o que deseja organizar em pelo menos oito caracteres.');
 if(!parsed.success){res.status(422);return res.locals.page('Revise sua solicitação','<section><div class="wrap"><p>Confira o e-mail, telefone e descreva o desafio em pelo menos oito caracteres.</p>'+landing()+'</div></section>');}
 const {id,website,privacy,...data}=parsed.data;
 if(privacy)data.privacyAcknowledgedAt=new Date().toISOString();
 try{
  tx(()=>{
   if(!run('INSERT OR IGNORE INTO leads(id,data) VALUES(?,?)',id,JSON.stringify(data)).changes)return;
   linkLead(id);
   if(data.interesse==='crm')run('UPDATE crm_lead_pipeline SET interest=? WHERE workspace_id=? AND lead_id=?','Demonstração do CRM',defaultWorkspace,id);
   enqueue('lead:'+id,null,'lead',{id});
   if(process.env.GROQ_PUBLIC_API_KEY?.trim())enqueue('lead-ai:'+id,null,'leadAi',{id});
  });
 }catch(error){
  if(!fromInstitutional)throw error;
  console.error('Falha ao registrar solicitação de diagnóstico',error.name);
  return diagnosticIssue(503,{},diagnosticFailed);
 }
 if(wantsJson)return res.json({received:true,message:diagnosticReceived});
 res.locals.go(
  fromInstitutional?'/#diagnostico':data.interesse==='crm'?'/demonstracao-crm':'/metodo#conteudo',
  fromInstitutional?diagnosticReceived:'Solicitação registrada. A equipe STAR 90 entrará em contato.'
 );
});
const authPage=(res,title,body)=>res.locals.page(title,`<section><div class="wrap narrow"><h1>${title}</h1>${body}</div></section>`);
app.get('/',(req,res)=>{
 const notice=req.session.notice;
 delete req.session.notice;
 res.send(institutionalPage(res.locals.csrf,randomUUID(),{notice:notice===diagnosticReceived?notice:'',failure:notice!==diagnosticReceived?notice:''}));
});
app.get('/privacidade',(_req,res)=>res.locals.page('Política de privacidade',institutionalLegal('privacidade')));
app.get('/termos',(_req,res)=>res.locals.page('Termos de uso',institutionalLegal('termos')));
app.get('/entrar',(req,res)=>{
 if(req.user)return res.redirect(destination(req.user));
 const notice=req.session.notice;
 delete req.session.notice;
 res.send(loginView(res.locals.csrf,notice||(pilotOnly&&!process.env.REQUIRE_TURSO?'Piloto temporário. Use somente dados de teste. Alterações são perdidas ao reiniciar.':'')));
});
const dummy=await password(secret());
app.post('/entrar',throttle(12),async(req,res)=>{
 const address=email.safeParse(req.body.email);
 const pilotLogin=pilotOnly&&address.success&&(await import('./pilot-login.js')).acceptPilot(address.data,req.body.password);
 const user=address.success&&get('SELECT u.email,u.project,u.password,'+userLookup,address.data);
 if(!(pilotOnly?pilotLogin:await verify(user?.password||dummy,String(req.body.password||'').slice(0,300)))||!user) return res.locals.go('/entrar','Confira o e-mail e a senha.');
 if(!crmEnabled&&user.crmScoped&&!user.agencyEligible)return res.status(403).send(loginView(res.locals.csrf,'O acesso ao CRM foi desativado.'));
 const returnTo=req.session.returnTo;
 await new Promise((resolve,reject)=>req.session.regenerate(e=>e?reject(e):resolve()));
 req.session.email=user.email;
 res.locals.go(user.project?(returnTo||'/cliente'):destination(user));
});
app.post('/sair',(req,res,next)=>req.session.destroy(e=>e?next(e):res.clearCookie('star90.sid').redirect(303,'/entrar')));
function issue(address,project,kind,send=true){
 const value=secret();
 run('DELETE FROM tokens WHERE email=? AND kind=?',address,kind);
 run('INSERT INTO tokens VALUES(?,?,?,?,?)',hash(value),address,project,kind,Date.now()+(kind==='invite'?72:1)*3600000);
 const id=randomUUID();
 if(send)enqueue(id,project,kind,{email:address,url:base+'/senha/'+value,hash:hash(value)});
 return '/senha/'+value;
}
app.get('/recuperar',(req,res)=>authPage(res,'Recuperar senha',res.locals.form('/recuperar',input('email','E-mail','','email')+button('Enviar instruções'))));
app.post('/recuperar',throttle(6),(req,res)=>{
 const address=email.safeParse(req.body.email);
 const user=address.success&&get('SELECT email,project FROM users WHERE email=?',address.data);
 if(user) tx(()=>issue(user.email,user.project,'reset'));
 res.locals.go('/recuperar','Se houver uma conta para este e-mail, enviaremos as instruções.');
});
const clientPasswordLength=12;
const passwordField=(name,label,max)=>`<div class="reset-password-field">
 <label for="reset-${name}">${label}</label><div class="reset-password-control">
 <input id="reset-${name}" name="${name}" type="password" autocomplete="new-password" minlength="12" maxlength="${max}" required>
 <button type="button" class="button" aria-controls="reset-${name}" data-reset-password-toggle data-field-label="${label}" hidden>Mostrar</button></div></div>`;
app.get('/senha/:token',(req,res)=>{
 const token=get('SELECT project FROM tokens WHERE hash=? AND expires>?',hash(req.params.token),Date.now());
 if(!token)return res.status(404).send('Link inválido ou expirado.');
 const max=token.project?clientPasswordLength:128;
 const hint=token.project?`Use uma senha de exatamente ${clientPasswordLength} caracteres.`:'Use de 12 a 128 caracteres.';
 authPage(res,'Definir senha',res.locals.form(req.path,`<p>${hint}</p>`+passwordField('password','Nova senha',max)+passwordField('confirm','Confirme a senha',max)+button('Salvar senha')));
});
app.post('/senha/:token',throttle(10),async(req,res)=>{
 const digest=hash(req.params.token);
 const pending=get('SELECT project FROM tokens WHERE hash=? AND expires>?',digest,Date.now());
 if(!pending)return res.status(404).send('Link inválido ou expirado.');
 const value=req.body.password;
 if(!validPassword(value)||(pending.project&&value.length!==clientPasswordLength)||value!==req.body.confirm){
  return res.locals.go(req.path,pending.project?`Use exatamente ${clientPasswordLength} caracteres e repita a mesma senha.`:'Confira o comprimento e a confirmação da senha.');
 }
 const encoded=await password(value);
 const changed=tx(()=>{
  const token=get('SELECT * FROM tokens WHERE hash=? AND expires>?',digest,Date.now());
  if(!token)return false;
  if(token.kind==='invite'){
   if(!run('INSERT OR IGNORE INTO users VALUES(?,?,?)',token.email,encoded,token.project).changes)return false;
  }else{
   run('UPDATE users SET password=? WHERE email=?',encoded,token.email);
   run("DELETE FROM sessions WHERE json_extract(data,'$.email')=?",token.email);
  }
  run('DELETE FROM tokens WHERE hash=?',digest);
  return true;
 });
 if(!changed)return res.status(404).send('Link inválido ou expirado.');
 res.locals.go('/entrar','Senha salva. Entre com seu e-mail.');
});
const auth=(req,res,next)=>{
 if(req.user)return next();
 if(req.originalUrl==='/cliente/videochamada'||/^\/cliente\/financeiro\/[a-f0-9-]{36}\?retorno=1$/.test(req.originalUrl))req.session.returnTo=req.originalUrl;
 res.redirect('/entrar');
};
const admin=(req,res,next)=>req.user&&!req.user.project&&(!req.user.crmScoped||(crmEnabled&&/^\/crm(?:\/|$)/.test(req.path))||/^\/agentes(?:\/|$)/.test(req.path))?next():res.sendStatus(403);
const project=(req,res,next)=>{
 const id=req.params.id||req.user?.project;
 if(!req.user||(req.user.project&&req.user.project!==id))return res.sendStatus(403);
 req.project=get('SELECT * FROM projects WHERE id=?',id);
 if(!req.project)return res.sendStatus(404);
 req.root=req.user.project?'/cliente':'/admin/projetos/'+id;
 next();
};
// Old bookmarks for Agency Agents lead to the independent, protected library.
app.get(/^\/admin\/crm\/agentes(?:\/|$)/,(req,res)=>res.redirect(302,req.originalUrl.replace(/^\/admin\/crm\/agentes/,agencyPath)));
if(!crmEnabled)app.use('/admin/crm',(_req,res)=>res.sendStatus(404));
app.use('/admin',auth,admin);
app.use('/cliente',auth,(req,res,next)=>req.user.project?project(req,res,next):res.redirect(destination(req.user)));
adminDashboard(app);
companyIntelligence(app);
app.use(agencyPath,workspaceAccess(true));
marketingRoutes(app);
agencyRoutes(app,initializeAgencyCatalog());
if(crmEnabled)await crmRoutes(app);
monthlyDeliveries(app);
commercialAgent(app);
outboundAdmin(app);
amGoals(app);
salesChatDiagnostics(app);
app.get('/admin/documentos',adminDocumentIndex);
app.post('/admin/projetos',(req,res)=>{
 const parsed=required.safeParse(req.body.name);
 const value=key=>typeof req.body[key]==='string'?req.body[key].trim().slice(0,300):'';
 const company={name:value('name'),legalName:value('legalName'),cnpj:value('cnpj'),location:value('location'),industry:value('industry')};
 const cnpj=normalizeCnpj(company.cnpj);
 if(!parsed.success||(company.cnpj&&!cnpj)){
  req.session.newCompany=company;
  return res.locals.go('/admin/empresas?nova=1#cadastro',parsed.success?cnpjMessages.invalid:'Informe o nome da empresa.');
 }
 const id=randomUUID();
 const profile={cnpj,legalName:company.legalName,location:company.location,primaryActivity:company.industry};
 tx(()=>{
  run('INSERT INTO projects(id,name) VALUES(?,?)',id,parsed.data);
  linkCrmCompany(id);
  if(Object.values(profile).some(Boolean))save(id,'companyProfile','main',profile,req.user.email);
 });
 delete req.session.newCompany;
 res.locals.go('/admin/projetos/'+id,'Empresa cadastrada.');
});
const adminProjects=express.Router({mergeParams:true});
adminProjects.use((req,_res,next)=>{
 req.companyHeader=()=>({
  profile:read(req.project.id,'companyProfile')?.data||{},
  subtitle:discCompanyHeader(req)
 });
 next();
});
app.use('/admin/projetos/:id',project,adminProjects);
calendarCallback(app);
calendarRoutes(adminProjects);
adminProjects.post('/situacao',(req,res)=>{
 const {status}=req.body;
 if(!['ativa','inativa'].includes(status))return res.sendStatus(400);
 const paused=status==='inativa'?1:0;
 tx(()=>{
  const changed=run('UPDATE projects SET paused=? WHERE id=? AND coalesce(paused,0)<>?',paused,req.project.id,paused);
  if(changed.changes)save(req.project.id,'companyStatus','main',{status},req.user.email);
 });
 res.locals.go(req.root,paused?'Empresa inativada. Automações pausadas.':'Empresa reativada. Automações retomadas.');
});
adminProjects.post('/config',(req,res)=>{
 const {start,customer,ai_limit}=req.body;
 const aiLimit=ai_limit==null||ai_limit===''?null:/^\d{1,4}$/.test(ai_limit)?Number(ai_limit):NaN;
 if(Number.isNaN(aiLimit)||(start&&!dateOK(start))||(customer&&!/^cus_[a-zA-Z0-9]+$/.test(customer)))return res.locals.go(req.root,'Confira a data e o identificador do cliente Asaas.');
 const saved=tx(()=>{
  const current=get('SELECT start FROM projects WHERE id=?',req.project.id);
  if(start&&start!==current.start&&!onboardingReady(req.project.id))return false;
  run('UPDATE projects SET start=?,customer=?,ai_limit=? WHERE id=?',start||null,customer||null,aiLimit,req.project.id);
  save(req.project.id,'config','main',{start,aiLimit},req.user.email);
  return true;
 });
 res.locals.go(req.root,saved?'Configuração atualizada.':'Conclua o checklist de onboarding antes de definir a data de início.');
});
adminProjects.post('/convite',throttle(12),(req,res)=>{
 const address=email.safeParse(req.body.email);
 if(!address.success||get('SELECT email FROM users WHERE email=?',address.data))return res.locals.go(req.root,'Confira se o e-mail é válido e ainda está disponível.');
 const manual=req.body.delivery==='link';
 const name=typeof req.body.name==='string'?req.body.name.trim():'';
 if(name.length>300)return res.locals.go(req.root+'#acesso-cliente','Informe um nome de até 300 caracteres.');
 const path=tx(()=>{
  if(name)save(req.project.id,'clientName',address.data,{name},req.user.email);
  const path=issue(address.data,req.project.id,'invite',!manual);
  save(req.project.id,'clientInvite','main',{email:address.data,hash:hash(path.slice('/senha/'.length)),manual},req.user.email);
  return path;
 });
 if(manual){
  const url=esc(new URL(path,base).href);
  return authPage(res,'Link de acesso do cliente',`<p>Convite para <strong>${esc(address.data)}</strong>. Compartilhe apenas com a pessoa convidada. O link vale por 72 horas e deixa de funcionar após a criação da senha.</p>
   <label>Link para criar a senha<input id="client-access-link" type="url" value="${url}" readonly></label>
   <button type="button" class="button" data-copy-client-access>Copiar link de acesso</button><p role="status" data-copy-client-status></p>
   <p><a href="${esc(req.root)}#acesso-cliente">Voltar à ficha da empresa</a></p>`);
 }
 if(demo&&!process.env.SMTP_URL)return authPage(res,'Convite de demonstração',`<a href="${path}">Abrir link de definição de senha</a><p>Validade de 72 horas.</p><a href="${req.root}">Voltar ao projeto</a>`);
 res.locals.go(req.root+'#acesso-cliente','Convite registrado para envio.');
});
app.get(['/admin/area-cliente','/admin/area-cliente/:section'],(req,res)=>{
 const section=req.params.section?'/'+req.params.section:'';
 const menu=clientSections.find(([path])=>path===section);
 if(!menu)return res.sendStatus(404);
 const route='/admin/area-cliente'+section;
 const requested=typeof req.query.empresa==='string'?req.query.empresa:null;
 const selectedId=requested??(req.query.trocar==='1'?null:req.session.adminClientCompany);
 const company=selectedId&&get('SELECT id FROM projects WHERE id=?',selectedId);
 if(company)return res.redirect('/admin/projetos/'+encodeURIComponent(company.id)+'/area-cliente'+section);
 const projects=all('SELECT id,name FROM projects ORDER BY name COLLATE NOCASE');
 const picker=projects.length?`<form class="panel picker-form" action="${route}">
  <label>Empresa<select name="empresa" required><option value="">Selecione uma empresa</option>
  ${projects.map(p=>`<option value="${esc(p.id)}"${p.id===req.session.adminClientCompany?' selected':''}>${esc(p.name)}</option>`).join('')}</select></label>${button('Continuar')}</form>`:
  '<p>Nenhuma empresa cadastrada.</p><a class="button" href="/admin/empresas?nova=1#cadastro">+ Nova empresa</a>';
 res.locals.page(menu[1],`<section class="admin-content"><div class="wrap"><h1>Área do Cliente</h1><h2>Escolher empresa · ${menu[1]}</h2>${picker}</div></section>`);
});
const client=express.Router();
const clientPreview=(fromAdminMenu)=>(req,res,next)=>{
 if(!['GET','HEAD'].includes(req.method))return res.sendStatus(405);
 const readable=/^\/(?:diagnostico|onboarding|reunioes|suporte|pesquisa-nps|dashboard|financeiro(?:\/[a-f0-9-]{36})?|materiais(?:\/(?:apostila|reconhecimento|disc))?|documentos(?:\/[a-f0-9-]{36}(?:\/baixar)?)?|fichas\/[1-7]|marcos\/(?:30|60|90)|relatorio(?:\/baixar)?)?\/?$/;
 if(!readable.test(req.path))return res.sendStatus(404);
 const root=req.root+(fromAdminMenu?'/area-cliente':'/visualizar-cliente');
 const section='/'+req.path.split('/')[1];
 const menuSection=clientSections.some(([path])=>path===section)?section:'';
 if(fromAdminMenu)req.session.adminClientCompany=req.project.id;
 req.clientPreview={root,back:req.root,admin:fromAdminMenu,name:req.project.name,
  switchUrl:'/admin/area-cliente'+menuSection+'?trocar=1'};
 req.root=req.clientPreview.root;
 res.locals.form=(_action,body,cls='panel')=>`<div class="${esc(cls)}"><fieldset disabled>${body}</fieldset></div>`;
 next();
};
adminProjects.use('/visualizar-cliente',clientPreview(false),client);
adminProjects.use('/area-cliente',clientPreview(true),client);
app.use('/cliente',client);
clientPreparation(client);
operations(adminProjects,true);operations(client,false);
finance(adminProjects,true);finance(client,false);
documents(adminProjects,true);documents(client,false);
supportRoutes(client);
npsRoutes(client,adminProjects);
recognitionRoutes(client);
recognitionRoutes(adminProjects,true);
discRoutes(client,adminProjects);
salesDashboardRoutes(client,adminProjects);
assistant(app,client);
app.use((req,res)=>res.status(404).send('Página não encontrada.'));
app.use((error,req,res,next)=>{
 console.error('Falha na aplicação',error.code||error.name);
 if(res.headersSent)return next(error);
 res.status(error.status||500).send('Não foi possível concluir. Volte à página e tente novamente.');
});
if(process.env.ADMIN_RECOVERY_PASSWORD){
 const parsed=email.safeParse(process.env.ADMIN_EMAIL);
 const result=await recoverAdmin(parsed.success?parsed.data:null,process.env.ADMIN_RECOVERY_PASSWORD);
 const messages={
  applied:'Recuperação administrativa concluída. Remova ADMIN_RECOVERY_PASSWORD do ambiente.',
  invalid:'Recuperação administrativa não aplicada. Confira ADMIN_EMAIL, SESSION_SECRET e o tamanho da senha.',
  missing:'Recuperação administrativa não aplicada. ADMIN_EMAIL precisa corresponder a uma conta administrativa existente.',
  used:'Recuperação administrativa já aplicada anteriormente. Remova ADMIN_RECOVERY_PASSWORD do ambiente.'
 };
 console.log(messages[result]);
}else if(process.env.ADMIN_EMAIL&&process.env.ADMIN_PASSWORD){
 const address=email.parse(process.env.ADMIN_EMAIL);
 if(!validPassword(process.env.ADMIN_PASSWORD))throw Error('ADMIN_PASSWORD precisa ter de 12 a 128 caracteres');
 if(!get('SELECT 1 FROM users WHERE email=?',address))run('INSERT INTO users VALUES(?,?,NULL)',address,await password(process.env.ADMIN_PASSWORD));
}
if(demo){
 for(const [id,name] of [['aurora','Aurora Equipamentos'],['vereda','Vereda Serviços']]){
  run('INSERT OR IGNORE INTO projects(id,name) VALUES(?,?)',id,name);
  const address=id+'@example.test';
  if(!get('SELECT 1 FROM users WHERE email=?',address))run('INSERT INTO users VALUES(?,?,?)',address,await password('Estrela-demo-90!'),id);
 }
}
const crmOwner=email.safeParse(process.env.ADMIN_EMAIL);
initializeCrm(crmOwner.success?crmOwner.data:null);
const {values:args}=parseArgs({options:{port:{type:'string'},host:{type:'string'},strictPort:{type:'boolean'}}});
const port=Number(args.port||process.env.PORT||3000);
app.listen(port,args.host||process.env.HOST||'127.0.0.1',()=>console.log('STAR 90 disponível na porta '+port));
function startBackgroundWork(){
 startWorker();
 startCommercialPlans();
 sdrWorker?.();
 startAgencyWorker();
 startRadar();
 startEditorial();
 startPerformance();
}
if(pilotOnly)startRadar();
if(!pilotOnly){
 if(process.env.NODE_ENV==='production')setTimeout(startBackgroundWork,5000).unref();
 else startBackgroundWork();
}
