import {review} from './ig-review.js';
import {pilot,unified,PilotLoginError} from './ig-pilot.js';
import {jobFor,paused} from './editorial-policy.js';
import {rateLimit} from 'express-rate-limit';
import {all} from './db.js';
import {brand,latest} from './marketing.js';
import {esc,button} from './view.js';
import {igPath,config,authorize,consume,connect,refresh,disconnect,accountFor,insightScope,publishScope} from './ig-account.js';
import {formats,enabled,prepare,check,publish,measure,cancel} from './ig-posts.js';

const url=([workspace,company],path=igPath)=>path+'?'+new URLSearchParams({workspace,company});
export const instagramLink=scope=>`<a class="admin-action" href="${esc(url(scope))}">Instagram · Integrações e publicações</a>`;
const hidden=(k,v)=>`<input type="hidden" name="${k}" value="${esc(v)}">`;
const date=t=>new Date(t).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
const states={building:'Preparando mídia',children:'Verificar itens do carrossel',waiting:'Aguardando processamento',ready:'Pronta para confirmação',
 sending:'Enviando · não repetir',published:'Publicada',failed:'Falha no preparo ou processamento',cancelled:'Cancelada',
 uncertain:'Envio sem confirmação · não repetir',confirmed:'Publicação confirmada pela Meta, sem ID recuperado'};
const metrics={views:'Visualizações',reach:'Alcance estimado',total_interactions:'Interações'};
function panel(scope,form){
 const cfg=config(),a=accountFor(scope),[w,c]=scope;
 const valid=cfg&&a?.expires>Date.now();
 const canSend=valid&&enabled()&&!paused(scope)&&a.scopes.split(',').includes(publishScope);
 const canMeasure=valid&&a.scopes.split(',').includes(insightScope);
 const submit=(action,controls,id='')=>form(url(scope),hidden('operation',action)+hidden('id',id)+hidden('revision',a?.revision)+controls,'mk-form');
 const auth=cfg?submit('connect',`<label>Usuário profissional esperado<input name="username" type="text" maxlength="31" required value="${esc(unified()?pilot.username:a?.username)}" ${unified()?"readonly":""} placeholder="@empresa"></label>
 ${process.env.PILOT_ONLY==="1"?"":"<label><input name=publish type=checkbox value=yes> Autorizar publicação de conteúdo</label>"}
 ${unified()?'<p>Login unificado da Meta · somente leitura do perfil e mídias. Reautorize em até 60 dias.</p>':`<label><input name="insights"  type="checkbox" value="yes"> Consultar métricas de mídia</label>
 <p>O login será feito no Instagram. Nenhuma senha será armazenada no STAR 90.</p>`}${button(a?'Reautorizar conta':'Conectar Instagram')}`):
 '<p>Configure a URL HTTPS, o aplicativo da Meta e a chave de proteção de tokens no servidor.</p>';
 const version=latest(scope)?.version;
 const pieces=version&&canSend?all(`SELECT s.id,json_extract(s.data,'$.attention') AS title,s.source FROM studio_pieces s
 WHERE s.workspace_id=? AND s.company_id=? AND s.version=? AND s.status='approved'
 AND NOT EXISTS(SELECT 1 FROM studio_pieces n WHERE n.workspace_id=s.workspace_id AND n.company_id=s.company_id AND n.parent=s.id)
 ORDER BY s.created DESC LIMIT 20`,w,c,version):[];
 const history=all('SELECT * FROM ig_posts WHERE workspace_id=? AND company_id=? ORDER BY created DESC LIMIT 30',w,c);
 const studio=url(scope,'/admin/agentes/marketing/estudio');
 return `<section class="admin-content"><div class="wrap agency-center mk">
 <a href="${esc(url(scope,'/admin/agentes/marketing'))}">← Agência de Marketing IA</a>
 <h1>Instagram · ${esc(brand(scope).name)}</h1>
 ${a?`<article><strong>@${esc(a.username)}</strong> · ${esc(a.kind)}<p>Token ${a.expires>Date.now()?'válido até':'expirado em'} ${date(a.expires)} BRT</p>
 <p>Permissões concedidas · ${esc(a.scopes)}</p>
 ${!unified()&&valid&&Date.now()-a.issued>=86400000?submit('refresh',button('Renovar acesso')):''}
 ${unified()&&valid?submit('review',button('Diagnóstico editorial · Ler até 25 publicações')):''}
 ${submit('disconnect','<p>Remove o token do marketing e cancela preparos pendentes. Para revogar a permissão do aplicativo, use as configurações do Instagram. Isso pode afetar o SDR.</p>'+button('Desconectar do marketing'))}</article>`:'<p>Nenhuma conta vinculada.</p>'}
 <details ${a?'':'open'}><summary>Login e permissões</summary>${auth}</details>
 <h2>Publicação manual</h2>
 <a href="${esc(url(scope,'/admin/agentes/marketing/calendario'))}">Calendário editorial</a>
 ${paused(scope)?'<p>Publicações suspensas.</p>':!enabled()?'<p>Envios desativados no servidor.</p>':!canSend?'<p>É preciso acesso válido e permissão de publicação.</p>':!pieces.length?'<p>Aprove uma peça no Estúdio Criativo.</p>':
 submit('prepare',`<label>Peça aprovada<select required name="piece">${pieces.map(p=>`<option value="${p.id}">${esc(p.title)} · ${p.id.slice(0,8)}</option>`).join('')}</select></label>
 <label>Formato<select name="format">${Object.entries(formats).filter(([k])=>!k.startsWith('story')||a.kind==='BUSINESS').map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label>
 <label>Divulgar uso de IA na mídia<select name="ai" required><option value="">Escolha</option><option value="yes">Sim</option><option value="no">Não</option></select></label>
 <p>Cada Story é publicado separadamente, sem legenda. Preparar cria um link temporário de mídia e envia os arquivos à Meta. A publicação exige confirmação adicional.</p>
 <label><input type="checkbox" required name="confirm" value="yes"> Autorizo o envio da mídia à Meta para @${esc(a.username)}.</label>${button('Preparar na Meta')}`)}
 <h2>Histórico de publicações</h2>
 ${history.map(j=>{
  const own=a&&a.account===j.account;
  const info=JSON.parse(j.metrics);
  const scheduled=!!jobFor(scope,j.id);
  const preparing=!scheduled&&['children','waiting','building','ready'].includes(j.status);
  const checking=(!scheduled&&['children','waiting'].includes(j.status))||['uncertain','sending'].includes(j.status);
  return `<article><small>${date(j.created)} BRT · ${formats[j.format]} · Conta ${esc(j.account)}</small>
  <h3>${states[j.status]}</h3><a href="${esc(studio+'&id='+j.piece)}">Revisar peça ${j.piece.slice(0,8)}</a> · Divulgação de IA ${j.ai?'sim':'não'}
  ${j.media?`<p>ID da mídia · ${esc(j.media)}</p>`:''}
  ${own&&checking?`<p>Consulte uma vez por minuto, até cinco vezes. Consultas realizadas · ${j.attempts}</p>${j.attempts<5?submit('check',button('Consultar processamento'),j.id):'<p>Confira o resultado diretamente no Instagram.</p>'}`:''}
  ${!scheduled&&own&&canSend&&j.status==='ready'?submit('publish',`<label>Digite ${esc(a.username)} para confirmar a conta<input name="username" type="text" required autocomplete="off"></label>
  <label><input type="checkbox" required name="confirm" value="yes"> Autorizo a publicação imediata desta peça em @${esc(a.username)}.</label>${button('Publicar agora no Instagram')}`,j.id):''}
  ${preparing?submit('cancel',button('Cancelar preparo'),j.id):''}
  ${info?`<p>${date(j.measured)} BRT · ${Object.entries(metrics).map(([k,label])=>label+' '+(info[k]??'indisponível')).join(' · ')}</p>`:''}
  ${own&&canMeasure&&j.status==='published'?submit('measure',button('Atualizar métricas'),j.id):''}</article>`;
 }).join('')||'<p>Nenhum envio registrado.</p>'}</div></section>`;
}
export function igRoutes(app){
 app.get(igPath+'/callback',async(req,res)=>{
  const r=consume(req.sessionID,req.user.email,req.query.state);
  if(!r)return res.sendStatus(403);
  const scope=[r.workspace_id,r.company_id,r.actor];
  if(!brand(scope))return res.sendStatus(403);
  if(req.query.error)return res.locals.go(url(scope),'Autorização cancelada.');
  try{
   await connect(r,req.query.code);
   return res.locals.go(url(scope),'Instagram conectado ao marketing.');
  }catch(error){
   if(unified()){
    const msg=error instanceof PilotLoginError?error.message:
     typeof req.query.code!=='string'||!req.query.code||req.query.code.length>8192?
      'Código de autorização ausente ou inválido.':'Falha na validação local ou ao salvar o vínculo.';
    console.warn('Instagram STAR 90:',msg);
    return res.locals.go(url(scope),msg);
   }
   return res.locals.go(url(scope),'Falha ao conectar. Confira a conta, o vínculo e as permissões solicitadas.');}
 });
 app.get(igPath,(req,res)=>res.locals.page('Instagram',panel(res.locals.marketing.scope,res.locals.form),{agencyStyles:true}));
 app.post(igPath,rateLimit({limit:20,windowMs:60000,keyGenerator:req=>req.user.email}),async(req,res)=>{
  const {scope}=res.locals.marketing;
  const {operation,id}=req.body;
  try{
   if(['cancel','publish','check'].includes(operation)&&typeof id==='string'){
    const plan=jobFor(scope,id);
    if(plan&&!(operation==='check'&&plan.state==='uncertain'))return res.sendStatus(409);
   }
   switch(operation){
    case 'review':{
     if(!unified())return res.sendStatus(404);
     res.set('Cache-Control','no-store');
     const html=await review(scope,req.body.revision).catch(()=>null);
     if(!html)return res.locals.go(url(scope),'Não foi possível ler as publicações do Instagram. Confira o acesso da conta.');
     return res.locals.page('Diagnóstico editorial',html,{agencyStyles:true});
    }
    case 'connect':{
     const destination=authorize(scope,req.sessionID,req.body);
     if(!unified())return res.redirect(303,destination);
     // End the same-origin form submission before navigating to Meta.
     return res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer',
      Refresh:'1; url='+destination}).send(`<!doctype html><html lang="pt-BR">
      <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <title>STAR 90 · Instagram</title>
      <style>body{background:#091524;color:#fff;font:18px/1.5 system-ui;margin:10vh auto;max-width:36em;padding:24px}a{color:#ffc070}a:first-of-type{display:inline-block;padding:14px 22px;background:#e3a978;color:#151515;border-radius:10px;font-weight:bold}</style>
      <main><h1>Abrindo a Meta…</h1><p>Confirme apenas a leitura do perfil e das mídias de @${esc(pilot.username)}.</p>
      <a href="${esc(destination)}" rel="noreferrer">Continuar na Meta</a>
      <p>Se a página não abrir automaticamente, use o botão acima em até 10 minutos.</p>
      <div><a href="${esc(url(scope))}">Voltar ao STAR 90</a></div></main></html>`);
    }
    case 'disconnect':disconnect(scope);break;
    case 'refresh':await refresh(scope);break;
    case 'prepare':await prepare(scope,req.body);break;
    case 'check':await check(scope,id);break;
    case 'publish':await publish(scope,id,req.body);break;
    case 'measure':await measure(scope,id);break;
    case 'cancel':cancel(scope,id);break;
    default:return res.sendStatus(422);
   }
   return res.locals.go(url(scope),'Operação registrada. Confira o histórico.');
  }catch{return res.locals.go(url(scope),'Operação não confirmada. Verifique histórico, permissões e limites antes de repetir.');}
 });
}
