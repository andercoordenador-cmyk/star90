import {guestVideoRoutes} from './video.js';
import {calendarCallback,calendarRoutes} from './calendar.js';
import express from 'express';
import helmet from 'helmet';
import {rateLimit} from 'express-rate-limit';
import {randomUUID} from 'node:crypto';
import {parseArgs} from 'node:util';
import {z} from 'zod';
import {get,all,run,tx,save,read,list,enqueue} from './db.js';
import {secret,hash,same,password,verify,validPassword,sessions,recoverAdmin} from './auth.js';
import {esc,input,area,button,form,layout,landing,billInfo} from './view.js';
import {dateOK,milestone,localDate} from './method.js';
import {operations} from './operations.js';
import {startWorker} from './worker.js';
import {finance,handleWebhook} from './finance.js';
import {assistant} from './assistant.js';

const app=express();
const base=process.env.APP_URL||process.env.RENDER_EXTERNAL_URL||'http://localhost:3000';
const demo=process.env.DEMO==='1'&&process.env.NODE_ENV!=='production';
if(process.env.TRUST_PROXY==='1') app.set('trust proxy',1);
app.use(helmet({contentSecurityPolicy:{directives:{imgSrc:["'self'","data:"]}},strictTransportSecurity:process.env.NODE_ENV==='production'?undefined:false}));
app.get('/healthz',(_req,res)=>{
 get('SELECT 1');
 res.set('Cache-Control','no-store').sendStatus(200);
});
app.use(express.static('public',{index:false}));
app.use(express.urlencoded({extended:false,limit:'48kb',parameterLimit:180}));
app.post('/webhooks/asaas',express.json({limit:'64kb'}),handleWebhook);
app.use(sessions());
app.use((req,res,next)=>{
 if(req.path!=='/'){res.set('X-Robots-Tag','noindex, nofollow');res.set('Cache-Control','no-store');}
 req.user=req.session.email&&get('SELECT email,project FROM users WHERE email=?',req.session.email);
 if(req.method==='POST'&&(!req.session.csrf||!same(req.body?._csrf,req.session.csrf))) return res.status(403).send('Sessão do formulário expirada. Recarregue a página.');
 req.session.csrf??=secret();
 res.locals.csrf=req.session.csrf;
 res.locals.form=(action,body,cls='panel')=>form(action,body,req.session.csrf,cls);
 res.locals.page=(title,body,opts={})=>{
  const notice=req.session.notice;
  delete req.session.notice;
  res.send(layout(title,body,{user:req.user,csrf:req.session.csrf,notice,...opts}));
 };
 res.locals.go=(url,notice)=>{if(notice)req.session.notice=notice;res.redirect(303,url);};
 next();
});
guestVideoRoutes(app);
const throttle=(limit)=>rateLimit({windowMs:15*60000,limit,message:'Muitas tentativas. Aguarde alguns minutos e tente novamente.'});
app.get('/',(req,res)=>{res.set('Cache-Control','no-store');res.locals.page('Método STAR Comercial',landing(res.locals.csrf,randomUUID()),{publicPage:true});});
const email=z.string().trim().toLowerCase().email().max(254);
const required=z.string().trim().min(1).max(300);
const lead=z.object({id:z.uuid(),name:required,company:required,email,phone:z.string().trim().regex(/^[0-9+(). -]{0,30}$/),challenge:z.string().trim().min(8).max(2000),website:z.literal('')});
app.post('/contato',throttle(8),(req,res)=>{
 const parsed=lead.safeParse(req.body);
 if(!parsed.success){res.status(422);return res.locals.page('Revise sua solicitação','<section><div class="wrap"><p>Confira o e-mail, telefone e descreva o desafio em pelo menos oito caracteres.</p>'+landing(res.locals.csrf,randomUUID())+'</div></section>');}
 const {id,website,...data}=parsed.data;
 tx(()=>{if(run('INSERT OR IGNORE INTO leads(id,data) VALUES(?,?)',id,JSON.stringify(data)).changes) enqueue('lead:'+id,null,'lead',{id});});
 res.locals.go('/#conteudo','Solicitação registrada. A consultoria usará seus dados para entrar em contato.');
});
const authPage=(res,title,body)=>res.locals.page(title,`<section><div class="wrap narrow"><h1>${title}</h1>${body}</div></section>`);
const loginFields=input('email','E-mail','','email')+input('password','Senha','','password');
app.get('/entrar',(req,res)=>req.user?res.redirect(req.user.project?'/cliente':'/admin'):authPage(res,'Área do cliente',res.locals.form('/entrar',loginFields+button('Entrar'))+'<a href="/recuperar">Recuperar senha</a>'));
const dummy=await password(secret());
app.post('/entrar',throttle(12),async(req,res)=>{
 const address=email.safeParse(req.body.email);
 const user=address.success&&get('SELECT * FROM users WHERE email=?',address.data);
 if(!await verify(user?.password||dummy,String(req.body.password||'').slice(0,300))||!user) return res.locals.go('/entrar','Confira o e-mail e a senha.');
 const returnTo=req.session.returnTo;
 await new Promise((resolve,reject)=>req.session.regenerate(e=>e?reject(e):resolve()));
 req.session.email=user.email;
 res.locals.go(user.project?(returnTo||'/cliente'):'/admin');
});
app.post('/sair',(req,res,next)=>req.session.destroy(e=>e?next(e):res.clearCookie('star90.sid').redirect(303,'/entrar')));
function issue(address,project,kind){
 const value=secret();
 run('DELETE FROM tokens WHERE email=? AND kind=?',address,kind);
 run('INSERT INTO tokens VALUES(?,?,?,?,?)',hash(value),address,project,kind,Date.now()+(kind==='invite'?72:1)*3600000);
 const id=randomUUID();
 enqueue(id,project,kind,{email:address,url:base+'/senha/'+value,hash:hash(value)});
 return '/senha/'+value;
}
app.get('/recuperar',(req,res)=>authPage(res,'Recuperar senha',res.locals.form('/recuperar',input('email','E-mail','','email')+button('Enviar instruções'))));
app.post('/recuperar',throttle(6),(req,res)=>{
 const address=email.safeParse(req.body.email);
 const user=address.success&&get('SELECT email,project FROM users WHERE email=?',address.data);
 if(user) tx(()=>issue(user.email,user.project,'reset'));
 res.locals.go('/recuperar','Se houver uma conta para este e-mail, enviaremos as instruções.');
});
app.get('/senha/:token',(req,res)=>{
 const token=get('SELECT kind FROM tokens WHERE hash=? AND expires>?',hash(req.params.token),Date.now());
 if(!token)return res.status(404).send('Link inválido ou expirado.');
 authPage(res,'Definir senha',res.locals.form(req.path,'<p>Use de 12 a 128 caracteres.</p>'+input('password','Nova senha','','password')+input('confirm','Confirme a senha','','password')+button('Salvar senha')));
});
app.post('/senha/:token',throttle(10),async(req,res)=>{
 if(!validPassword(req.body.password)||req.body.password!==req.body.confirm)return res.locals.go(req.path,'Confira o comprimento e a confirmação da senha.');
 const digest=hash(req.params.token);
 const encoded=await password(req.body.password);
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
const admin=(req,res,next)=>req.user&&!req.user.project?next():res.sendStatus(403);
const project=(req,res,next)=>{
 const id=req.params.id||req.user?.project;
 if(!req.user||(req.user.project&&req.user.project!==id))return res.sendStatus(403);
 req.project=get('SELECT * FROM projects WHERE id=?',id);
 if(!req.project)return res.sendStatus(404);
 req.root=req.user.project?'/cliente':'/admin/projetos/'+id;
 next();
};
app.use('/admin',auth,admin);
app.use('/cliente',auth,(req,res,next)=>req.user.project?project(req,res,next):res.redirect('/admin'));
app.get('/admin',(req,res)=>{
 const leads=all('SELECT * FROM leads ORDER BY created DESC').map(l=>({...l,data:JSON.parse(l.data)}));
 const projects=all('SELECT * FROM projects ORDER BY name');
 const attention=all("SELECT kind,status,tries FROM jobs WHERE status IN ('failed','pending') AND kind!='lead' ORDER BY tries DESC LIMIT 20");
 res.locals.page('Painel da consultoria',`<section><div class="wrap"><p class="eyebrow">CONSULTORIA</p><h1>Painel de projetos</h1><div class="grid two"><div><h2>Empresas</h2>${projects.map(p=>{
 const d=read(p.id,'diagnostic')?.data;
 const next=p.start&&[30,60,90].find(day=>!read(p.id,'milestone',String(day))?.data.approved);
 return `<div class="panel"><a href="/admin/projetos/${p.id}"><strong>${esc(p.name)}</strong></a><p>${d?.status==='submitted'?'Diagnóstico a revisar. ':''}${next?'Próximo marco: Dia '+next+' · '+localDate(milestone(p.start,next)):''}</p></div>`;
 }).join('')}${res.locals.form('/admin/projetos',input('name','Nome da empresa')+button('Cadastrar empresa'))}</div><div><h2>Solicitações</h2>${leads.map(l=>`<article class="panel"><h3>${esc(l.data.company)}</h3><p>${esc(l.data.name)} · ${esc(l.data.email)} ${esc(l.data.phone)}</p><p>${esc(l.data.challenge)}</p>${get("SELECT status FROM jobs WHERE id=?",'lead:'+l.id)?.status==='done'?'<p>Acompanhamento concluído.</p>':res.locals.form('/admin/solicitacoes/'+l.id,button('Concluir acompanhamento'),'')}</article>`).join('')||'<p>Nenhuma solicitação registrada.</p>'}<h3>Automações que exigem atenção</h3>${attention.map(j=>`<p>${esc(j.kind)} · ${j.status==='failed'?'Falhou':'Aguardando'} · ${j.tries} tentativa(s)</p>`).join('')||'<p>Nenhuma pendência de entrega.</p>'}</div></div></div></section>`);
});
app.post('/admin/solicitacoes/:id',(req,res)=>{run("UPDATE jobs SET status='done' WHERE id=? AND kind='lead'",'lead:'+req.params.id);res.locals.go('/admin','Acompanhamento concluído.');});
app.post('/admin/projetos',(req,res)=>{
 const parsed=required.safeParse(req.body.name);
 if(!parsed.success)return res.locals.go('/admin','Informe o nome da empresa.');
 const id=randomUUID();
 run('INSERT INTO projects(id,name) VALUES(?,?)',id,parsed.data);
 res.locals.go('/admin/projetos/'+id,'Empresa cadastrada.');
});
const adminProjects=express.Router({mergeParams:true});
app.use('/admin/projetos/:id',project,adminProjects);
calendarCallback(app);
calendarRoutes(adminProjects);
adminProjects.post('/config',(req,res)=>{
 const {start,customer,paused,ai_limit}=req.body;
 const aiLimit=ai_limit==null||ai_limit===''?null:/^\d{1,4}$/.test(ai_limit)?Number(ai_limit):NaN;
 if(Number.isNaN(aiLimit)||(start&&!dateOK(start))||(customer&&!/^cus_[a-zA-Z0-9]+$/.test(customer)))return res.locals.go(req.root,'Confira a data e o identificador do cliente Asaas.');
 tx(()=>{
  run('UPDATE projects SET start=?,customer=?,paused=?,ai_limit=? WHERE id=?',start||null,customer||null,paused==='on'?1:0,aiLimit,req.project.id);
  save(req.project.id,'config','main',{start,paused:paused==='on',aiLimit},req.user.email);
 });
 res.locals.go(req.root,'Configuração atualizada.');
});
adminProjects.post('/convite',throttle(12),(req,res)=>{
 const address=email.safeParse(req.body.email);
 if(!address.success||get('SELECT email FROM users WHERE email=?',address.data))return res.locals.go(req.root,'Confira se o e-mail é válido e ainda está disponível.');
 const path=tx(()=>issue(address.data,req.project.id,'invite'));
 if(demo&&!process.env.SMTP_URL)return authPage(res,'Convite de demonstração',`<a href="${path}">Abrir link de definição de senha</a><p>Validade de 72 horas.</p><a href="${req.root}">Voltar ao projeto</a>`);
 res.locals.go(req.root,'Convite registrado para envio.');
});
const client=express.Router();
app.use('/cliente',client);
operations(adminProjects,true);operations(client,false);
finance(adminProjects,true);finance(client,false);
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
const {values:args}=parseArgs({options:{port:{type:'string'},host:{type:'string'},strictPort:{type:'boolean'}}});
const port=Number(args.port||process.env.PORT||3000);
app.listen(port,args.host||process.env.HOST||'127.0.0.1',()=>console.log('STAR 90 disponível na porta '+port));
startWorker();
