import {rateLimit} from 'express-rate-limit';
import {all,get,list,read,save,tx} from './db.js';
import {button,companyPage,esc} from './view.js';

const kind='fathomRecording';
const base='https://api.fathom.ai/external/v1';
const settings='https://developers.fathom.ai/quickstart';
const help='https://help.fathom.video/en/articles/449472';
const key=()=>process.env.FATHOM_API_KEY?.trim();
const owner=()=>String(process.env.FATHOM_OWNER_EMAIL||process.env.ADMIN_EMAIL||'').trim().toLowerCase();
export const fathomAvailableFor=req=>Boolean(owner()&&req.user?.email?.toLowerCase()===owner()&&!req.user.project&&!req.clientPreview);
const path=req=>req.root+'/reunioes/fathom';
const text=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
const idOf=value=>(typeof value==='string'||Number.isSafeInteger(value))&&/^[1-9]\d{0,18}$/.test(String(value))?String(value):'';
const dateFormat=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
const when=value=>Number.isFinite(Date.parse(value))?dateFormat.format(new Date(value)):'Data indisponível';
const apiLimit=rateLimit({windowMs:60_000,limit:20,message:'Aguarde um minuto antes de consultar novamente.'});
const link=(url,label)=>`<a class="admin-action" href="${esc(url)}">${esc(label)}</a>`;

async function fathom(endpoint,query){
 const url=base+'/'+endpoint+(query?'?'+new URLSearchParams(query):'');
 const response=await fetch(url,{headers:{'X-Api-Key':key()},redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!response.ok)throw Object.assign(Error('Fathom'),{status:response.status});
 return await response.json();
}
const describe=error=>{
 if([401,403].includes(error?.status))return 'O Fathom recusou a chave ou não liberou acesso a esta gravação.';
 if(error?.status===429)return 'Limite de consultas do Fathom atingido. Aguarde um pouco e tente novamente.';
 if(error?.status===404)return 'A gravação ou o conteúdo solicitado ainda está indisponível no Fathom.';
 return 'Não foi possível consultar o Fathom agora. Tente novamente.';
};
const hidden=(name,value)=>`<input type="hidden" name="${name}" value="${esc(value)}">`;
const cursorFrom=value=>text(value,512);
async function meetings(cursor){
 const response=await fathom('meetings',{include_action_items:'true',...(cursor?{cursor}:{})});
 if(!Array.isArray(response?.items))throw Error('Resposta inválida do Fathom');
 return response;
}
function meetingData(item){
 const title=text(item.meeting_title||item.title,300)||'Reunião sem título';
 const date=text(item.recording_start_time||item.scheduled_start_time||item.created_at,50);
 const actions=(Array.isArray(item.action_items)?item.action_items:[]).slice(0,100).map(action=>({
  description:text(action?.description,2000),assignee:text(action?.assignee?.name,200)
 })).filter(action=>action.description);
 return {title,date,actions};
}
export function fathomMeetingPanel(req){
 if(!fathomAvailableFor(req))return '';
 return `<section class="panel admin-panel"><h2>Fathom · Anotações da reunião</h2>
 <p>Agende pelo Google Meet. Depois da captura pelo Fathom, vincule a gravação a esta empresa para consultar o resumo e a transcrição aqui.</p>
 <div class="client-actions">${link(path(req),'Abrir anotações do Fathom')}
 <a class="admin-action" href="${help}" target="_blank" rel="noopener noreferrer">Configurar captura no Fathom</a></div></section>`;
}
function page(req,res,body){
 res.locals.page('Anotações do Fathom',companyPage(req,'/reunioes',
  `<section class="panel admin-panel"><h2>Anotações do Fathom</h2>${link(req.root+'/reunioes','Voltar para reuniões')}${body}</section>`));
}
function available(req,res,next){
 if(!fathomAvailableFor(req))return res.sendStatus(403);
 if(!key())return page(req,res,`<p>Para consultar resumos e transcrições, crie uma chave em API Access no Fathom e configure FATHOM_API_KEY no Render.</p><a class="admin-action" href="${settings}" target="_blank" rel="noopener noreferrer">Ver como gerar a chave do Fathom</a>`);
 next();
}
async function index(req,res){
 const {id}=req.project;
 const linked=list(id,kind).filter(row=>!row.data.unlinked&&row.data.owner===owner()).sort((a,b)=>b.data.date.localeCompare(a.data.date));
 const local=linked.length?`<ul class="admin-list">${linked.map(row=>`<li><div><strong>${esc(row.data.title)}</strong><span class="admin-meta">${esc(when(row.data.date))}</span></div>${link(path(req)+'/'+row.key,'Ver anotações')}</li>`).join('')}</ul>`:'<p>Nenhuma gravação vinculada a esta empresa.</p>';
 let remote=link(path(req)+'?buscar=1','Buscar gravações no Fathom');
 if(req.query.buscar==='1'){
  const cursor=cursorFrom(req.query.cursor);
  try{
   const response=await meetings(cursor);
   const occupied=new Set(all("SELECT key FROM records WHERE kind=? AND json_extract(data,'$.unlinked') IS NULL",kind).map(row=>row.key));
   const choices=response.items.filter(item=>idOf(item?.recording_id)&&!occupied.has(idOf(item.recording_id)));
   const next=cursorFrom(response.next_cursor);
   remote=`<p>Confira o título e a data antes de vincular uma gravação a ${esc(req.project.name)}.</p>`+
    (choices.length?`<ul class="admin-list">${choices.map(item=>{
     const itemData=meetingData(item);
     return `<li><div><strong>${esc(itemData.title)}</strong><span class="admin-meta">${esc(when(itemData.date))}</span></div>${res.locals.form(path(req)+'/vincular',hidden('recording',idOf(item.recording_id))+hidden('cursor',cursor)+button('Vincular a esta empresa'),'')}</li>`;
    }).join('')}</ul>`:'<p>Nenhuma gravação disponível nesta página.</p>')+
    (next?link(path(req)+'?'+new URLSearchParams({buscar:'1',cursor:next}),'Mais gravações'):'');
  }catch(error){remote=`<p role="status">${esc(describe(error))}</p>`+remote;}
 }
 page(req,res,`<h3>Reuniões desta empresa</h3>${local}<h3>Vincular uma gravação</h3>${remote}`);
}
async function associate(req,res){
 const id=idOf(req.body.recording),cursor=cursorFrom(req.body.cursor);
 if(!id)return res.sendStatus(400);
 try{
  const response=await meetings(cursor);
  const found=response.items.find(item=>idOf(item?.recording_id)===id);
  if(!found)return res.locals.go(path(req),'A gravação saiu desta página. Busque novamente.');
  const success=tx(()=>{
   if(get("SELECT 1 FROM records WHERE kind=? AND key=? AND json_extract(data,'$.unlinked') IS NULL",kind,id))return false;
   save(req.project.id,kind,id,{...meetingData(found),owner:owner()},req.user.email);
   return true;
  });
  res.locals.go(success?path(req)+'/'+id:path(req),success?'Gravação vinculada.':'Esta gravação já está vinculada.');
 }catch(error){res.locals.go(path(req),describe(error));}
}
async function detail(req,res){
 const id=idOf(req.params.recording);
 const item=id&&read(req.project.id,kind,id)?.data;
 if(!item||item.unlinked||item.owner!==owner())return res.sendStatus(404);
 const transcript=req.query.transcricao==='1';
 const endpoint='recordings/'+id+'/'+(transcript?'transcript':'summary');
 let notes;
 try{
  const response=await fathom(endpoint);
  if(transcript){
   const lines=Array.isArray(response?.transcript)?response.transcript:[];
   notes=lines.length?`<ol class="admin-list">${lines.slice(0,10000).map(line=>`<li><div><strong>${esc(text(line?.speaker?.display_name,200)||'Participante')}</strong> <span class="admin-meta">${esc(text(line?.timestamp,30))}</span><p>${esc(text(line?.text,12000))}</p></div></li>`).join('')}</ol>`:'<p>O Fathom ainda não retornou a transcrição.</p>';
   if(lines.length>10000)notes+='<p>A transcrição excedeu o limite de exibição desta página.</p>';
  }else{
   const summary=text(response?.summary?.markdown_formatted,40000);
   notes=summary?`<div class="admin-message">${esc(summary)}</div>`:'<p>O Fathom ainda não retornou o resumo.</p>';
  }
 }catch(error){notes=`<p role="status">${esc(describe(error))}</p>`;}
 const actions=!transcript&&item.actions.length?`<h3>Próximas ações sugeridas</h3><ul class="list">${item.actions.map(action=>`<li>${esc(action.description)}${action.assignee?' · '+esc(action.assignee):''}</li>`).join('')}</ul>`:'';
 const unlink=res.locals.form(path(req)+'/'+id+'/desvincular','<button class="admin-secondary">Desvincular desta empresa</button>','');
 page(req,res,`<h3>${esc(item.title)}</h3><p class="admin-meta">${esc(when(item.date))}</p><div class="client-actions">${link(path(req),'Voltar para anotações')}${link(path(req)+'/'+id+(transcript?'':'?transcricao=1'),transcript?'Ver resumo':'Ler transcrição')}${link(req.root+'/fichas/4','Registrar decisões')}</div>${notes}${actions}${unlink}`);
}
function unlink(req,res){
 const id=idOf(req.params.recording);
 const removed=id&&tx(()=>{
  const item=read(req.project.id,kind,id)?.data;
  if(!item||item.unlinked||item.owner!==owner())return false;
  save(req.project.id,kind,id,{...item,unlinked:true},req.user.email);
  return true;
 });
 if(!removed)return res.sendStatus(404);
 res.locals.go(path(req),'Gravação desvinculada desta empresa.');
}
export function fathomRoutes(router){
 router.get('/reunioes/fathom',available,apiLimit,index);
 router.post('/reunioes/fathom/vincular',available,apiLimit,associate);
 router.get('/reunioes/fathom/:recording',available,apiLimit,detail);
 router.post('/reunioes/fathom/:recording/desvincular',available,apiLimit,unlink);
}
