import {fileURLToPath} from 'node:url';
import {createHash,createHmac,createPrivateKey,randomBytes,randomUUID,sign} from 'node:crypto';
import {get,run,read,save,tx} from './db.js';
import {same} from './auth.js';
import {rateLimit} from 'express-rate-limit';
import {esc,button} from './view.js';

const host='8x8.vc';
const roomCapacity=4;
const seatLifetime=120000;
const seatRenewal=90000;
const stageId=/^star90[a-f0-9]{32}$/;
const activeRoom=room=>get("SELECT 1 FROM records WHERE kind='videoCall' AND key='main' AND json_extract(data,'$.room')=? LIMIT 1",room);
const guestKey=process.env.SESSION_SECRET||randomBytes(32);
const guestLifetime=24*60*60*1000;
const guestRow=project=>get('SELECT * FROM video_guest_links WHERE project=?',project);
const guestSignature=nonce=>createHmac('sha256',guestKey).update('star90-video-guest:'+nonce).digest('base64url');
const roomStatusSignature=room=>createHmac('sha256',guestKey).update('star90-video-status:'+room).digest('base64url');
const seatSignature=(room,role,session)=>createHmac('sha256',guestKey).update('star90-video-seat:'+room+':'+role+':'+session).digest('base64url');
const roomStatusPath=(room,role,seat)=>'/video/status/'+room+'/'+role+'/'+seat;
function reserveSeat(room,role,session){
 const seat=seatSignature(room,role,session);
 const now=Date.now();
 return tx(()=>{
  if(!activeRoom(room))return null;
  run('DELETE FROM video_room_seats WHERE expires<=?',now);
  const registered=get('SELECT 1 FROM video_room_seats WHERE room=? AND seat=?',room,seat);
  const limit=role==='host'?1:roomCapacity-1;
  if(!registered&&get('SELECT COUNT(*) AS seats FROM video_room_seats WHERE room=? AND role=?',room,role).seats>=limit)return null;
  run('INSERT INTO video_room_seats(room,seat,role,expires) VALUES(?,?,?,?) ON CONFLICT(room,seat) DO UPDATE SET expires=MAX(expires,excluded.expires)',
   room,seat,role,now+seatLifetime);
  return {expires:now+seatLifetime,status:roomStatusPath(room,role,seat)};
 });
}
const guestPath=nonce=>'/video/convite/'+nonce+'.'+guestSignature(nonce);
const portalUrl=path=>new URL(path,process.env.APP_URL||process.env.RENDER_EXTERNAL_URL||'http://localhost:3000').href;
const videoBrandPath='/video/identidade';
const videoBrandAssets={logo:'marca-01.png',avatar:'video-am-avatar.png',palco:'video-am-stage.png'};
const videoBrandUrl=asset=>portalUrl(videoBrandPath+'/'+asset);
export function videoConfiguration(env=process.env){
 const app=env.JAAS_APP_ID?.trim()||'';
 const keyId=env.JAAS_KEY_ID?.trim()||'';
 const raw=env.JAAS_PRIVATE_KEY?.trim()||'';
 const issues=[];
 if(!app)issues.push('JAAS_APP_ID está ausente.');
 else if(!/^vpaas-magic-cookie-[a-zA-Z0-9-]+$/.test(app))issues.push('JAAS_APP_ID deve ser o ID do aplicativo, começando com vpaas-magic-cookie-. Copie com a tradução da página desativada.');
 const shortId=keyId.includes('/')?keyId.split('/').at(-1):keyId;
 if(!keyId)issues.push('JAAS_KEY_ID está ausente.');
 else if(!/^[a-zA-Z0-9_-]+$/.test(shortId)||keyId.includes('/')&&keyId!==app+'/'+shortId)issues.push('JAAS_KEY_ID deve ser o trecho após a barra ou o ID completo da chave do mesmo aplicativo.');
 let key;
 if(!raw)issues.push('JAAS_PRIVATE_KEY está ausente.');
 else{
  const pem=raw.replace(/\\r\\n|\\n/g,'\n').trim().replace(/^["']|["']$/g,'').trim();
  const block=pem.match(/^-----BEGIN (RSA PRIVATE KEY|PRIVATE KEY)-----([\sA-Za-z0-9+/=]+)-----END \1-----$/);
  try{
   if(block){
    const lines=block[2].replace(/\s/g,'').match(/.{1,64}/g);
    if(lines)key=createPrivateKey('-----BEGIN '+block[1]+'-----\n'+lines.join('\n')+'\n-----END '+block[1]+'-----');
   }
  }catch{}
  if(key?.asymmetricKeyType!=='rsa')issues.push('JAAS_PRIVATE_KEY deve conter o arquivo privado RSA inteiro, incluindo as linhas BEGIN e END.');
 }
 return issues.length?{issues,config:null}:{issues,config:{app,kid:app+'/'+shortId,key}};
}
const configuration=()=>videoConfiguration().config;
export const embeddedEnabled=()=>Boolean(configuration());
export const newRoom=()=> 'star90'+randomUUID().replace(/-/g,'');
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
function credentials(config,{room,identity,admin,guest=false,expires=Infinity}){
 const now=Math.floor(Date.now()/1000);
 const participantId=createHash('sha256').update(config.app+'|'+identity).digest('hex');
 const body={
  aud:'jitsi',iss:'chat',sub:config.app,room,nbf:now-10,exp:Math.min(now+900,Math.floor(expires/1000)),
  context:{
   user:{id:participantId,email:'star90-'+participantId.slice(0,24)+'@example.com',name:admin?'AM Consultoria':guest?'Convidado AM Consultoria':'Cliente STAR 90',moderator:admin?'true':'false',...(admin?{avatar:videoBrandUrl('avatar')}:{})},
   features:{recording:admin,livestreaming:false,transcription:false,'outbound-call':false},
   room:{regex:false}
  }
 };
 const message=encode({alg:'RS256',kid:config.kid,typ:'JWT'})+'.'+encode(body);
 return message+'.'+sign('RSA-SHA256',Buffer.from(message),config.key).toString('base64url');
}
export function embeddedActions(req,res,meeting,admin){
 const root=req.root;
 const available=stageId.test(meeting?.room||'');
 const {config,issues}=videoConfiguration();
 const join=available&&config?`<a class="button" href="${root}/videochamada">Entrar na sala de vídeo</a>`:'';
 if(!admin)return {join,management:''};
 if(!config){
  const diagnostics=`<div class="video-setup"><p>Revise a configuração de vídeo em <strong>Render → star90 → Environment</strong>.</p><ul>${issues.map(issue=>'<li>'+esc(issue)+'</li>').join('')}</ul></div>`;
  return {join,management:`<details class="video-manage"><summary>Gerenciar sala</summary>${diagnostics}</details>`};
 }
 const action=available?'close':'open';
 const label=available?'Retirar sala do portal':'Abrir sala de vídeo agora';
 const controls=res.locals.form(root+'/videochamada/incorporada',`<input type="hidden" name="action" value="${action}"><button class="admin-secondary">${label}</button>`,'');
 return {join,management:`<details class="video-manage"><summary>Gerenciar sala</summary>${controls}</details>`};
}
function brandedVideoPage(res,title,content,toolbar=''){
 res.type('html').send(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow">
  <title>${esc(title)} | AM Consultoria</title><link rel="stylesheet" href="/video-guest.css?v=3"><link rel="stylesheet" href="/action-buttons.css?v=5"><link rel="stylesheet" href="/star90-theme.css?v=1"></head>
  <body class="video-page"><header class="guest-brand"><div class="guest-brand-identity"><img src="/marca-01.png" alt=""><span>AM Consultoria</span></div>${toolbar}</header>
  <main>${content}</main></body></html>`);
}
function renderRoom(res,config,room,jwt,seat,retry,toolbar='',notice='',admin=false,csrf=''){
 res.set('Cache-Control','private, no-store');
 res.set('Referrer-Policy','origin');
 res.set('Permissions-Policy','camera=(self "https://8x8.vc"), microphone=(self "https://8x8.vc"), fullscreen=(self "https://8x8.vc")');
 res.set('Content-Security-Policy',`default-src 'self'; script-src 'self' https://${host}/${config.app}/external_api.js; frame-src https://${host}; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`);
 const stage=`<section class="guest-call" aria-label="Sala de vídeo">
  <div class="video-stage">
   <div class="guest-monogram" aria-hidden="true">AM</div>
   <div class="video-room" id="video-room" ${admin?'data-host="true"':''} data-room-status="${esc(seat.status)}" data-seat-lifetime="${seatLifetime}" data-branding="${esc(videoBrandUrl('tema'))}" data-brand-logo="${esc(videoBrandUrl('logo'))}"
    data-room="${esc(config.app+'/'+room)}" data-token="${esc(jwt)}"></div>
   <p id="video-recording-status" class="video-recording-status" role="status" hidden>Gravando</p>
  </div>
  ${admin?`<dialog id="video-exit-dialog" data-end-url="${esc(retry+'/encerrar')}" data-csrf="${esc(csrf)}" data-room="${esc(room)}" class="video-exit-dialog" aria-labelledby="video-exit-title">
   <h2 id="video-exit-title">Sair da reunião?</h2>
   <p>Escolha se os outros participantes podem continuar na sala.</p>
   <form method="dialog" class="video-toolbar">
    <button value="cancel">Cancelar</button>
    <button value="leave">Sair só eu</button>
    <button value="end" class="button">Encerrar para todos</button>
   </form></dialog>`:''}
  <div class="video-stage-status">${notice?`<p role="status">${esc(notice)}</p>`:''}<p role="status" id="video-room-status">Carregando sala de vídeo.</p>
   <p>A sala comporta até ${roomCapacity} pessoas. Com o consultor presente, a gravação é solicitada quando entra a segunda pessoa.</p>
   <p id="video-room-retry" hidden><a class="button" href="${esc(retry)}">Tentar entrar novamente</a></p>
   <noscript>Ative o JavaScript para participar da chamada.</noscript></div>
  <script defer src="https://${host}/${config.app}/external_api.js"></script><script defer src="/video-room.js?v=8"></script>
  ${toolbar?'<script defer src="/app.js?v=3"></script>':''}
 </section>`;
 return brandedVideoPage(res,'Sala de vídeo',stage,toolbar);
}
function renderRoomFull(res,retry,role){
 res.status(409).set('Cache-Control','private, no-store');
 const message=role==='host'?'A vaga de consultor está reservada. Volte para o navegador que já abriu a sala ou aguarde a liberação da vaga.':'As três vagas de convidados estão reservadas. Aguarde uma vaga e tente entrar novamente.';
 return brandedVideoPage(res,'Sala de vídeo sem vagas',`<section class="guest-lobby"><h1>Sala de vídeo sem vagas</h1><p>${message}</p>
  <a class="button" href="${esc(retry)}">Tentar entrar novamente</a></section>`);
}
export function videoRoomSettings(req,res){
 const token=process.env.JAAS_SETTINGS_AUTH_TOKEN?.trim();
 const app=process.env.JAAS_APP_ID?.trim();
 if(!token||!app)return res.sendStatus(404);
 if(!same(req.get('Authorization')||'','Bearer '+token))return res.sendStatus(403);
 const parts=typeof req.body?.fqn==='string'?req.body.fqn.split('/'):[];
 if(parts.length!==2||parts[0]!==app||!stageId.test(parts[1])||!activeRoom(parts[1]))return res.sendStatus(404);
 return res.set('Cache-Control','no-store').json({maxOccupants:roomCapacity,visitorsEnabled:false});
}
export function guestVideoRoutes(app){
 app.get('/video/status/:room/:role/:seat',(req,res)=>{
  const {room,role,seat}=req.params;
  res.set('Cache-Control','private, no-store');
  if(!stageId.test(room)||!['host','guest'].includes(role)||!/^[a-zA-Z0-9_-]{43}$/.test(seat)||!same(seat,seatSignature(room,role,req.sessionID)))return res.sendStatus(404);
  if(!activeRoom(room))return res.sendStatus(410);
  const now=Date.now();
  const current=get('SELECT expires FROM video_room_seats WHERE room=? AND seat=? AND expires>?',room,seat,now);
  if(!current)return res.sendStatus(409);
  const expires=current.expires-now<seatRenewal?now+seatLifetime:current.expires;
  if(expires!==current.expires){
   const updated=run('UPDATE video_room_seats SET expires=MAX(expires,?) WHERE room=? AND seat=? AND expires>?',expires,room,seat,now);
   if(!updated.changes)return res.sendStatus(409);
  }
  return res.set('X-Video-Seat-Lifetime',String(expires-now)).sendStatus(204);
 });
 app.get('/video/status/:room/:signature',(req,res)=>{
  const {room,signature}=req.params;
  res.set('Cache-Control','private, no-store');
  if(!stageId.test(room)||!/^[a-zA-Z0-9_-]{43}$/.test(signature)||!same(signature,roomStatusSignature(room)))return res.sendStatus(404);
  return res.sendStatus(activeRoom(room)?204:410);
 });

 const crossOrigin={'Access-Control-Allow-Origin':`https://${host}`,'Cross-Origin-Resource-Policy':'cross-origin'};
 app.get(videoBrandPath+'/tema',(_req,res)=>res.set(crossOrigin).json({
  backgroundColor:'#080f20',backgroundImageUrl:videoBrandUrl('palco'),
  logoImageUrl:videoBrandUrl('logo'),avatarBackgrounds:['#ffbf27']
 }));
 for(const [asset,filename] of Object.entries(videoBrandAssets)){
  const path=fileURLToPath(new URL('./public/'+filename,import.meta.url));
  app.get(videoBrandPath+'/'+asset,(_req,res)=>res.set(crossOrigin).sendFile(path));
 }

 app.get('/video/convite/:token',rateLimit({windowMs:15*60000,limit:80}), (req,res)=>{
  res.set('Cache-Control','private, no-store');
  res.set('Referrer-Policy','no-referrer');
  const unavailable=()=>{
   res.status(404);
   return brandedVideoPage(res,'Convite indisponível','<section class="guest-lobby"><h1>Convite indisponível</h1><p>Peça um novo link à AM Consultoria.</p></section>');
  };
  const parts=/^([a-zA-Z0-9_-]{32})\.([a-zA-Z0-9_-]{43})$/.exec(req.params.token);
  if(!parts||!same(parts[2],guestSignature(parts[1])))return unavailable();
  const config=configuration();
  const link=get('SELECT * FROM video_guest_links WHERE nonce=? AND expires>?',parts[1],Date.now());
  if(!config||!link||!stageId.test(link.room)||read(link.project,'videoCall')?.data.room!==link.room)return unavailable();
  const join=guestPath(link.nonce)+'?entrar=1';
  if(req.query.entrar!=='1'){
   return brandedVideoPage(res,'Convite para videochamada',`<section class="guest-lobby">
    <div class="guest-monogram" aria-hidden="true">AM</div>
    <div><h1>Videochamada com a AM Consultoria</h1><p>Entre como convidado. O navegador poderá pedir acesso à câmera e ao microfone.</p></div>
    <a class="button" href="${esc(join)}">Entrar na videochamada</a>
   </section>`);
  }
  req.session.videoGuestIdentity??=randomUUID();
  const seat=reserveSeat(link.room,'guest',req.sessionID);
  if(!seat)return renderRoomFull(res,join,'guest');
  const jwt=credentials(config,{room:link.room,identity:'guest:'+req.session.videoGuestIdentity,guest:true,admin:false,expires:Math.min(link.expires,seat.expires)});
  renderRoom(res,config,link.room,jwt,seat,join);
 });
}
export function videoRoutes(router,admin){
 router.get('/videochamada',(req,res)=>{
  const config=configuration();
  const meeting=read(req.project.id,'videoCall')?.data;
  if(!config||!stageId.test(meeting?.room||''))return res.locals.go(req.root,'A sala de vídeo ainda não está disponível.');
  const role=admin?'host':'guest';
  const retry=req.root+'/videochamada';
  const seat=reserveSeat(meeting.room,role,req.sessionID);
  if(!seat)return renderRoomFull(res,retry,role);
  const jwt=credentials(config,{room:meeting.room,identity:req.user.email,admin,expires:seat.expires});
  let controls='';
  if(admin){
   const link=guestRow(req.project.id);
   const active=link?.room===meeting.room&&link.expires>Date.now();
   if(active){
    const expires=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(link.expires));
    controls=`<div class="panel"><h2>Link de convidado</h2><p>Válido até ${esc(expires)} (horário de Brasília). Compartilhe com quem deve participar da chamada.</p><label>Link para entrar sem cadastro <input readonly id="video-guest-link" value="${esc(portalUrl(guestPath(link.nonce)))}"></label><button class="button" type="button" data-copy="video-guest-link" data-copy-success="Link do convidado copiado." data-copy-failure="Selecione e copie o link no campo acima.">Copiar link do convidado</button><p role="status"></p>`+
     res.locals.form(req.root+'/videochamada/convite','<input type="hidden" name="action" value="revoke">'+button('Revogar link'),'')+'</div>';
   }else{
    controls=`<div class="panel"><h2>Link de convidado</h2><p>Gere um link de 24 horas para os convidados entrarem sem cadastro.</p>`+
     res.locals.form(req.root+'/videochamada/convite','<input type="hidden" name="action" value="create">'+button('Gerar link de convidado'),'')+'</div>';
   }
  }
  const toolbar=`<div class="video-toolbar">
   ${admin?`<button type="button" id="video-record" disabled>Iniciar gravação</button>
    <button type="button" id="video-exit" disabled>Sair da reunião</button>`:''}
   ${controls?`<details class="video-invite"><summary>Convidar cliente</summary>${controls}</details>`:''}
   <a href="${esc(req.root)}">${admin?'Voltar à empresa':'Voltar ao portal'}</a></div>`;
  const notice=req.session.notice;
  delete req.session.notice;
  renderRoom(res,config,meeting.room,jwt,seat,retry,toolbar,notice,admin,res.locals.csrf);
 });
 router.post('/videochamada/encerrar',(req,res)=>{
  if(!admin)return res.sendStatus(403);
  const room=req.body.room;
  if(typeof room!=='string'||!stageId.test(room))return res.sendStatus(400);
  const {id}=req.project;
  tx(()=>{
   const current=read(id,'videoCall')?.data;
   if(current?.room!==room)return;
   save(id,'videoCall','main',{...current,room:null},req.user.email);
   run('DELETE FROM video_guest_links WHERE project=? AND room=?',id,room);
   run('DELETE FROM video_room_seats WHERE room=?',room);
  });
  return res.sendStatus(204);
 });
 router.post('/videochamada/convite',(req,res)=>{
  if(!admin)return res.sendStatus(403);
  const {action}=req.body;
  if(!['create','revoke'].includes(action))return res.sendStatus(400);
  const project=req.project.id;
  const outcome=tx(()=>{
   const room=read(project,'videoCall')?.data.room;
   if(!stageId.test(room||''))return false;
   if(action==='revoke'){
    run('DELETE FROM video_guest_links WHERE project=?',project);
   }else{
    run('INSERT INTO video_guest_links(project,nonce,room,expires) VALUES(?,?,?,?) ON CONFLICT(project) DO UPDATE SET nonce=excluded.nonce,room=excluded.room,expires=excluded.expires',
     project,randomBytes(24).toString('base64url'),room,Date.now()+guestLifetime);
   }
   return true;
  });
  if(!outcome)return res.locals.go(req.root,'Abra uma sala de vídeo antes de gerar o convite.');
  res.locals.go(req.root+'/videochamada',action==='create'?'Link de convidado gerado.':'Link de convidado revogado.');
 });
 router.post('/videochamada/incorporada',(req,res)=>{
  if(!admin)return res.sendStatus(403);
  const {action}=req.body;
  if(!['open','close'].includes(action))return res.sendStatus(400);
  if(action==='open'&&!embeddedEnabled())return res.locals.go(req.root+(req.body.origem==='avulsa'?'/reunioes/avulsa':''),'Configure o serviço de vídeo no Render.');
  tx(()=>{
   const active=read(req.project.id,'videoCall')?.data;
   const room=stageId.test(active?.room||'');
   if(action==='open'&&!room)save(req.project.id,'videoCall','main',{...active,room:newRoom()},req.user.email);
   if(action==='close'&&room){
    save(req.project.id,'videoCall','main',{room:null},req.user.email);
    run('DELETE FROM video_room_seats WHERE room=?',active.room);
   }
  });
  res.locals.go(action==='open'?req.root+'/videochamada':req.root+'/reunioes',action==='close'?'Sala retirada da área da empresa.':'');
 });
}
