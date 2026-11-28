import {embeddedEnabled,newRoom} from './video.js';
import {createCipheriv,createDecipheriv,createHash,randomBytes,randomUUID} from 'node:crypto';
import {get,run,read,save,tx} from './db.js';
import {dateOK,localDate} from './method.js';
import {input,button,esc,isConsultant} from './view.js';

const zone='America/Sao_Paulo';
const tokenUrl='https://oauth2.googleapis.com/token';
const eventsUrl='https://www.googleapis.com/calendar/v3/calendars/primary/events';
const scope='https://www.googleapis.com/auth/calendar.events.owned';
const config=()=>{
 const {GOOGLE_CALENDAR_CLIENT_ID:client_id,GOOGLE_CALENDAR_CLIENT_SECRET:client_secret,SESSION_SECRET}=process.env;
 const origin=process.env.APP_URL||process.env.RENDER_EXTERNAL_URL;
 if(client_id&&client_secret&&SESSION_SECRET&&origin)return {client_id,client_secret,redirect_uri:new URL('/admin/google-agenda/retorno',origin).href};
};
const account=email=>get('SELECT * FROM calendar_accounts WHERE email=?',email);
const secretKey=()=>createHash('sha256').update('star90:google-calendar:'+process.env.SESSION_SECRET).digest();
function encrypt(token,email){
 const iv=randomBytes(12);
 const aes=createCipheriv('aes-256-gcm',secretKey(),iv);
 aes.setAAD(Buffer.from(email));
 return [iv,Buffer.concat([aes.update(token,'utf8'),aes.final()]),aes.getAuthTag()].map(x=>x.toString('base64url')).join('.');
}
function decrypt(value,email){
 const [iv,cipher,tag]=value.split('.').map(x=>Buffer.from(x,'base64url'));
 const aes=createDecipheriv('aes-256-gcm',secretKey(),iv);
 aes.setAAD(Buffer.from(email));
 aes.setAuthTag(tag);
 return Buffer.concat([aes.update(cipher),aes.final()]).toString('utf8');
}
async function google(url,{access,form,body}={}){
 const response=await fetch(url,{
  method:form||body?'POST':'GET',
  headers:{...(access?{Authorization:'Bearer '+access}:{}),...(form?{'Content-Type':'application/x-www-form-urlencoded'}:body?{'Content-Type':'application/json'}:{})},
  body:form?new URLSearchParams(form):body?JSON.stringify(body):undefined,
  signal:AbortSignal.timeout(9000)
 });
 const data=await response.json().catch(()=>null);
 if(!response.ok||!data)throw Object.assign(Error('Google API'),{status:response.status,code:data?.error});
 return data;
}
async function calendarEvent(credentials,integration,email,meeting,title,root){
 const tokens=await google(tokenUrl,{form:{client_id:credentials.client_id,client_secret:credentials.client_secret,grant_type:'refresh_token',refresh_token:decrypt(integration.secret,email)}});
 const access=tokens.access_token;
 const eventUrl=eventsUrl+'/'+meeting.id;
 let event;
 try{event=await google(eventUrl,{access});}catch(error){
  if(error.status!==404)throw error;
  try{
   event=await google(eventsUrl+'?conferenceDataVersion=1&sendUpdates=none',{access,body:{
    id:meeting.id,summary:title,visibility:'private',
    start:{dateTime:meeting.start,timeZone:zone},end:{dateTime:meeting.end,timeZone:zone},
    ...(meeting.room?{description:'Entre na sala pelo STAR 90: '+new URL(root+'/videochamada',credentials.redirect_uri).href}:{conferenceData:{createRequest:{requestId:meeting.id,conferenceSolutionKey:{type:'hangoutsMeet'}}}})
   }});
  }catch(error){
   if(error.status!==409)throw error;
   event=await google(eventUrl,{access});
  }
 }
 return event;
}
const meetLink=event=>{
 const url=event.hangoutLink||event.conferenceData?.entryPoints?.find(point=>point.entryPointType==='video')?.uri;
 return /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(url||'')?url:'';
};
const meetRejected=event=>event.conferenceData?.createRequest?.status?.statusCode==='failure';
const tactiqSetup='https://help.tactiq.io/en/articles/10066236-how-to-install-the-tactiq-extension';
const tactiqMeetings='https://app.tactiq.io/';
export function tactiqMeetingPanel(root){
 return `<section class="panel admin-panel"><h2>Tactiq para Google Meet</h2>
 <p>Entre no Google Meet em um computador com o Tactiq instalado e conectado no Chrome ou Edge. Avise os participantes antes de usar a transcrição.</p>
 <div class="client-actions">
  <a class="admin-action" href="${tactiqSetup}" target="_blank" rel="noopener noreferrer">Configurar extensão Tactiq</a>
  <a class="admin-action" href="${tactiqMeetings}" target="_blank" rel="noopener noreferrer">Abrir minhas transcrições</a>
  <a class="admin-action" href="${esc(root)}/fichas/4">Registrar decisões no STAR 90</a>
 </div></section>`;
}
const instantRecord=(project,email)=>read(project,'instantMeet',email)?.data;
const instantPath='/reunioes/avulsa';
export const instantMeetingLink=req=>`<a class="button" href="${esc(req.root+instantPath)}">+ Reunião avulsa</a>`;
function instantMeetingPage(req,res){
 const {email}=req.user;
 const meeting=instantRecord(req.project.id,email);
 const root=req.root;
 const embedded=embeddedEnabled();
 const videoAction=embedded?res.locals.form(root+'/videochamada/incorporada',
  '<input type="hidden" name="action" value="open"><input type="hidden" name="origem" value="avulsa">'+button('Abrir reunião em vídeo'),''):'';
 const integration=account(email);
 const active=meeting?.expires>Date.now()&&meeting.google===integration?.google_email;
 const ready=active&&meeting.url;
 const pending=active&&!meeting.failed&&!ready;
 const status=ready?'Link pronto':pending?'Preparando link':active&&meeting.failed?'Link indisponível':'Aguardando preparação';
 const time=active?`${meeting.start.slice(11,16)}–${meeting.end.slice(11,16)}`:'A definir';
 const date=active?localDate(meeting.start.slice(0,10)):'Sem horário confirmado';
 const stages=[
  ['Preparação',active||pending?'done':'current'],
  ['Geração do link',ready?'done':active?'current':''],
  ['Pronta para entrar',ready?'current':'']
 ];
 let content;
 if(!config())content='<p>O Google Agenda ainda precisa ser configurado.</p>';
 else if(!integration)content=res.locals.form(root+'/agenda/conectar','<input type="hidden" name="origem" value="avulsa">'+button('Conectar Google Agenda'),'');
 else if(ready){
  content=`<label for="instant-meet-link">Link do Google Meet</label><input id="instant-meet-link" readonly value="${esc(meeting.url)}">
  <div class="admin-meet-links"><button type="button" class="admin-secondary" data-copy="instant-meet-link" data-copy-success="Link copiado." data-copy-failure="Selecione e copie o link acima.">Copiar link</button>
  <a class="button" href="${esc(meeting.url)}" target="_blank" rel="noopener noreferrer">Entrar como anfitrião no Meet</a><p role="status"></p></div>`;
 }else{
  content='<p>Gere um link do Google Meet para esta empresa.</p>'+
   res.locals.form(root+'/agenda/avulsa',button(pending?'Concluir geração do link':'Gerar link do Meet'),'');
 }
 const url=esc(root);
 res.locals.page('Reunião avulsa',`<section class="admin-content instant-meeting"><div class="wrap">
  <a class="admin-back" href="${url}/reunioes">Voltar para reuniões</a>
  <div class="panel instant-meeting-hero">
   <ol class="instant-meeting-stages" aria-label="Etapas da reunião">${stages.map(([label,state])=>
    `<li${state?` class="is-${state}"`:''}${state==='current'?' aria-current="step"':''}>${label}</li>`
   ).join('')}</ol>
   <h1>Reunião avulsa · ${esc(req.project.name)}</h1>
   <p class="instant-meeting-date">${esc(date)}${active?' · '+esc(time):''}</p>
   <div class="instant-meeting-actions">${videoAction}
    ${embedded?`<details class="video-manage"><summary>Usar Google Meet</summary>${content}</details>`:content}
   </div>
   <dl class="instant-meeting-facts">
    <div><dt>Horário de Brasília</dt><dd>${esc(time)}</dd></div>
    <div><dt>Consultor</dt><dd>${isConsultant(email)?'Anderson Magalhães':esc(email)}</dd></div>
    <div><dt>Empresa</dt><dd>${esc(req.project.name)}</dd></div>
   </dl>
  </div>
  <nav class="company-tabs instant-meeting-tabs" aria-label="Seções da reunião">
   <a href="${url+instantPath}" aria-current="page">Visão geral</a>
   <a href="${url}/fichas/4">Pauta e registro</a>
   <a href="${url}/pendencias">Tarefas</a>
  </nav>
  <div class="instant-meeting-overview" aria-label="Resumo da reunião">
   <div class="panel"><span>Status</span><strong>${status}</strong></div>
   <div class="panel"><span>Duração prevista</span><strong>${active?`${Math.round((Date.parse(meeting.end+'Z')-Date.parse(meeting.start+'Z'))/60000)} min`:'—'}</strong></div>
   <div class="panel"><span>Plataforma</span><strong>${ready||!embedded?'Google Meet':'Sala STAR 90 ou Google Meet'}</strong></div>
  </div>
  ${tactiqMeetingPanel(root)}
 </div></section>`);
}
function guestDate(meeting){
 return meeting?.start?`<p>${localDate(meeting.start.slice(0,10))}, às ${esc(meeting.start.slice(11,16))} (horário de Brasília)</p>`:'';
}
export const calendarMeetingDate=guestDate;
export function calendarPanel(req,res){
 const {email}=req.user;
 const integration=account(email);
 const heading='<strong>Google Agenda</strong>';
 if(!config())return `<div>${heading}<span class="admin-meta">Configure as credenciais no Render</span></div>`;
 if(!integration)return `<div>${heading}<span class="admin-meta">Conta não conectada</span></div>`+
  res.locals.form(req.root+'/agenda/conectar','<button class="admin-secondary">Conectar Google Agenda</button>','');
 const pending=read(req.project.id,'calendarPending')?.data;
 const busy=pending?.id&&!pending.completed;
 const current=`<div>${heading}<span class="admin-meta">Conectado · ${esc(integration.google_email)}</span></div>`;
 const options='<label>Duração<select name="duration"><option value="30">30 minutos</option><option value="60">60 minutos</option><option value="90">90 minutos</option></select></label>';
 const embedded=embeddedEnabled();
 const platform=embedded?'<label>Plataforma<select name="platform"><option value="room">Sala STAR 90</option><option value="meet">Google Meet · usar com Tactiq</option></select></label>':'';
 const action=busy?
  (pending.owner===email?res.locals.form(req.root+'/agenda/criar',`<p>Reunião em criação. ${localDate(pending.start.slice(0,10))}, às ${esc(pending.start.slice(11,16))}.</p>`+button('Concluir geração do link'),''):'<p>O administrador que iniciou a reunião precisa concluir a geração do link.</p>'):
  res.locals.form(req.root+'/agenda/criar','<div class="grid three">'+input('date','Data da reunião','','date')+input('time','Horário de Brasília','','time')+options+platform+'</div>'+button(embedded?'Agendar reunião':'Agendar e gerar link do Meet'),'');
 return current+`<details class="video-manage" ${busy?'open':''}><summary>Agendar reunião</summary>${action}${res.locals.form(req.root+'/agenda/conectar','<button class="admin-secondary">Reconectar conta Google</button>','')}</details>`;
}
export function calendarCallback(app){
 app.get('/admin/google-agenda/retorno',async(req,res)=>{
  const pending=req.session.calendarOAuth;
  delete req.session.calendarOAuth;
  if(!pending||pending.email!==req.user.email||pending.expires<Date.now()||req.query.state!==pending.state)return res.status(400).send('Autorização expirada. Volte ao projeto e tente novamente.');
  const root='/admin/projetos/'+pending.project+(pending.instant?instantPath:'/reunioes');
  if(!config()||typeof req.query.code!=='string')return res.locals.go(root,'O Google Agenda não foi conectado.');
  try{
   const access=await google(tokenUrl,{form:{...config(),code:req.query.code,code_verifier:pending.verifier,grant_type:'authorization_code'}});
   const profile=await google('https://openidconnect.googleapis.com/v1/userinfo',{access:access.access_token});
   if(!access.refresh_token||!access.scope?.split(' ').includes(scope)||typeof profile.email!=='string'||!profile.email_verified)throw Error('Google account');
   run('INSERT INTO calendar_accounts VALUES(?,?,?) ON CONFLICT(email) DO UPDATE SET google_email=excluded.google_email,secret=excluded.secret',req.user.email,profile.email,encrypt(access.refresh_token,req.user.email));
   res.locals.go(root,'Google Agenda conectado.');
  }catch{
   res.locals.go(root,'Não foi possível conectar o Google Agenda. Autorize a criação de eventos e tente novamente.');
  }
 });
}
export function calendarRoutes(router){
 router.get(instantPath,instantMeetingPage);
 router.post('/agenda/conectar',(req,res)=>{
  const credentials=config();
  const instant=req.body.origem==='avulsa';
  if(!credentials)return res.locals.go(req.root+(instant?instantPath:'/reunioes'),'Configure as credenciais do Google Agenda no Render.');
  const verifier=randomBytes(32).toString('base64url');
  const state=randomBytes(32).toString('base64url');
  req.session.calendarOAuth={email:req.user.email,project:req.project.id,instant,verifier,state,expires:Date.now()+600000};
  const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search=new URLSearchParams({client_id:credentials.client_id,redirect_uri:credentials.redirect_uri,scope:'openid email '+scope,response_type:'code',access_type:'offline',prompt:'consent select_account',state,code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')});
  res.redirect(303,url.href);
 });
 router.post('/agenda/avulsa',async(req,res)=>{
  const {email}=req.user;
  const {id:project,name}=req.project;
  const destination=req.root+instantPath;
  const credentials=config(),integration=account(email);
  if(!credentials||!integration)return res.locals.go(destination,'Conecte o Google Agenda para gerar o link.');
  const meeting=tx(()=>{
   const current=instantRecord(project,email);
   const now=Date.now();
   if(current?.expires>now&&!current.failed&&current.google===integration.google_email)return current;
   const expires=now+30*60000;
   const localTime=ms=>new Intl.DateTimeFormat('sv-SE',{dateStyle:'short',timeStyle:'medium',timeZone:zone}).format(ms).replace(' ','T');
   const next={id:randomUUID().replace(/-/g,''),google:integration.google_email,start:localTime(now),end:localTime(expires),expires};
   save(project,'instantMeet',email,next,email);
   return next;
  });
  if(meeting.url)return res.locals.go(destination);
  try{
   const event=await calendarEvent(credentials,integration,email,meeting,'Reunião avulsa · '+name,req.root);
   const url=meetLink(event),failed=meetRejected(event);
   if(url||failed)tx(()=>{
    const current=instantRecord(project,email);
    if(current?.id===meeting.id&&!current.url)save(project,'instantMeet',email,{...meeting,url,failed},email);
   });
   res.locals.go(destination,url?'Link do Meet pronto.':failed?'O Google recusou a geração do link.':'O Google ainda está gerando o link. Clique em Concluir geração do link.');
  }catch{
   res.locals.go(destination,'Não foi possível falar com o Google Agenda. Tente concluir a geração do link ou reconecte sua conta na seção Reuniões.');
  }
 });
 router.post('/agenda/criar',async(req,res)=>{
  const credentials=config(),email=req.user.email,project=req.project.id;
  const integration=account(email);
  if(!credentials||!integration)return res.locals.go(req.root+'/reunioes','Conecte o Google Agenda para gerar o link.');
  let meeting=read(project,'calendarPending')?.data;
  if(!meeting?.id||meeting.completed){
   const {date,time,duration,platform}=req.body;
   if(platform!==undefined&&!['room','meet'].includes(platform))return res.locals.go(req.root+'/reunioes','Escolha uma plataforma válida.');
   if(typeof date!=='string'||!dateOK(date)||typeof time!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)||!['30','60','90'].includes(duration))return res.locals.go(req.root+'/reunioes','Informe uma data, horário e duração válidos.');
   const start=date+'T'+time+':00';
   const now=new Intl.DateTimeFormat('sv-SE',{dateStyle:'short',timeStyle:'medium',timeZone:zone}).format(new Date()).replace(' ','T');
   if(start<=now)return res.locals.go(req.root+'/reunioes','Escolha um horário futuro.');
   const end=new Date(Date.parse(start+'Z')+Number(duration)*60000).toISOString().slice(0,19);
   const useRoom=embeddedEnabled()&&platform!=='meet';
   meeting={id:randomUUID().replace(/-/g,''),owner:email,google:integration.google_email,start,end,...(useRoom?{room:newRoom()}:{})};
   tx(()=>save(project,'calendarPending','main',meeting,email));
  }
  if(meeting.owner!==email||meeting.google!==integration.google_email)return res.locals.go(req.root+'/reunioes','Use a conta Google que iniciou a reunião.');
  try{
   const event=await calendarEvent(credentials,integration,email,meeting,'STAR 90 · '+req.project.name,req.root);
   if(meeting.room){
    tx(()=>{
     const pending=read(project,'calendarPending')?.data;
     if(pending?.id!==meeting.id||pending.completed)return;
     save(project,'videoCall','main',{room:meeting.room,start:meeting.start,end:meeting.end},email);
     save(project,'calendarPending','main',{...meeting,completed:true},email);
    });
    return res.locals.go(req.root+'/reunioes','Reunião agendada. O cliente pode entrar na sala dentro do STAR 90.');
   }
   const meet=meetLink(event);
   if(!meet){
    if(meetRejected(event)){
     tx(()=>{if(read(project,'calendarPending')?.data.id===meeting.id)save(project,'calendarPending','main',{...meeting,completed:true},email);});
     return res.locals.go(req.root+'/reunioes','O evento foi criado, mas o Google recusou o link do Meet. Confira o evento no Google Agenda.');
    }
    return res.locals.go(req.root+'/reunioes','O Google está gerando a videochamada. Use Concluir geração do link nesta seção.');
   }
   tx(()=>{
    const pending=read(project,'calendarPending')?.data;
    if(pending?.id!==meeting.id||pending.completed)return;
    save(project,'videoCall','main',{url:meet,start:meeting.start,end:meeting.end},email);
    save(project,'calendarPending','main',{...meeting,completed:true},email);
   });
   res.locals.go(req.root+'/reunioes','Reunião no Google Agenda criada. O link do Meet está disponível para a empresa.');
  }catch{
   res.locals.go(req.root+'/reunioes','O Google Agenda não respondeu ou a autorização expirou. Reconecte a conta, se necessário, e clique em Concluir geração do link.');
  }
 });
}
