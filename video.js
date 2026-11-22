import {createHash,createPrivateKey,randomUUID,sign} from 'node:crypto';
import {read,save,tx} from './db.js';
import {esc,button} from './view.js';

const host='8x8.vc';
const stageId=/^star90[a-f0-9]{32}$/;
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
function credentials(config,{room,user,admin}){
 const now=Math.floor(Date.now()/1000);
 const participantId=createHash('sha256').update(config.app+'|'+user.email).digest('hex');
 const body={
  aud:'jitsi',iss:'chat',sub:config.app,room,nbf:now-10,exp:now+900,
  context:{
   user:{id:participantId,email:'star90-'+participantId.slice(0,24)+'@example.com',name:admin?'Consultoria STAR 90':'Cliente STAR 90',moderator:admin?'true':'false'},
   features:{recording:false,livestreaming:false,transcription:false,'outbound-call':false},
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
 if(!admin)return join;
 if(!config)return `<div class="video-setup"><p>Revise a configuração de vídeo em <strong>Render → star90 → Environment</strong>.</p><ul>${issues.map(issue=>'<li>'+esc(issue)+'</li>').join('')}</ul></div>`;
 const controls=available?
  res.locals.form(root+'/videochamada/incorporada',`<input type="hidden" name="action" value="close">`+button('Retirar sala do portal'),''):
  res.locals.form(root+'/videochamada/incorporada',`<input type="hidden" name="action" value="open">`+button('Abrir sala de vídeo agora'),'');
 return join+controls;
}
export function videoRoutes(router,admin){
 router.get('/videochamada',(req,res)=>{
  const config=configuration();
  const meeting=read(req.project.id,'videoCall')?.data;
  if(!config||!stageId.test(meeting?.room||''))return res.locals.go(req.root,'A sala de vídeo ainda não está disponível.');
  const jwt=credentials(config,{room:meeting.room,user:req.user,admin});
  res.set('Cache-Control','private, no-store');
  res.set('Referrer-Policy','no-referrer');
  res.set('Permissions-Policy','camera=(self "https://8x8.vc"), microphone=(self "https://8x8.vc"), fullscreen=(self "https://8x8.vc")');
  res.set('Content-Security-Policy',`default-src 'self'; script-src 'self' https://${host}/${config.app}/external_api.js; frame-src https://${host}; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`);
  res.locals.page('Sala de vídeo',`<section><div class="wrap"><h1>Sala de vídeo STAR 90</h1><p>${esc(req.project.name)}</p>
   <div class="video-room" id="video-room" data-room="${esc(config.app+'/'+meeting.room)}" data-token="${esc(jwt)}"></div>
   <p role="status" id="video-room-status">Carregando sala de vídeo.</p>
   <p id="video-room-retry" hidden><a class="button" href="${req.root}/videochamada">Tentar entrar novamente</a></p>
   <noscript>Ative o JavaScript para participar da chamada.</noscript>
   ${admin?`<label>Link do cliente <input readonly value="${esc(new URL('/cliente/videochamada',process.env.APP_URL||process.env.RENDER_EXTERNAL_URL||'http://localhost:3000').href)}"></label>`:''}
   <p><a href="${req.root}">Voltar à empresa</a></p>
   <script defer src="https://${host}/${config.app}/external_api.js"></script><script defer src="/video-room.js"></script></div></section>`);
 });
 router.post('/videochamada/incorporada',(req,res)=>{
  if(!admin)return res.sendStatus(403);
  const {action}=req.body;
  if(!['open','close'].includes(action))return res.sendStatus(400);
  if(action==='open'&&!embeddedEnabled())return res.locals.go(req.root,'Configure o serviço de vídeo no Render.');
  tx(()=>{
   const active=read(req.project.id,'videoCall')?.data;
   const room=stageId.test(active?.room||'');
   if(action==='open'&&!room)save(req.project.id,'videoCall','main',{room:newRoom()},req.user.email);
   if(action==='close'&&room)save(req.project.id,'videoCall','main',{room:null},req.user.email);
  });
  res.locals.go(action==='open'?req.root+'/videochamada':req.root,action==='close'?'Sala retirada da área da empresa.':'');
 });
}
