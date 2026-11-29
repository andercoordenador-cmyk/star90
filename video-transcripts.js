import {createHmac,timingSafeEqual} from 'node:crypto';
import {all,list,read,save,tx} from './db.js';
import {companyPage,esc} from './view.js';

const kind='videoTranscript';
const path='/reunioes/transcricoes';
const maxBytes=512*1024;
const secret=()=>process.env.JAAS_WEBHOOK_SECRET?.trim();
export const roomTranscriptionEnabled=()=>process.env.JAAS_TRANSCRIPTION_ENABLED==='1'&&Boolean(secret());
const dateTime=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});

function validSignature(header,body,now=Date.now()){
 if(typeof header!=='string'||!Buffer.isBuffer(body))return false;
 const fields=header.split(',').map(field=>field.trim());
 const timestamps=fields.filter(field=>/^t=\d{10}$/.test(field));
 if(timestamps.length!==1)return false;
 const stamp=timestamps[0].slice(2);
 if(Math.abs(now-Number(stamp)*1000)>5*60*1000)return false;
 const expected=createHmac('sha256',secret()).update(stamp+'.').update(body).digest();
 return fields.some(field=>{
  if(!/^v1=[A-Za-z0-9+/]{43}=$/.test(field))return false;
  return timingSafeEqual(expected,Buffer.from(field.slice(3),'base64'));
 });
}
function downloadUrl(value){
 if(typeof value!=='string'||value.length>8192)return null;
 try{
  const url=new URL(value);
  const host=url.hostname;
  const storage=/(?:^|\.)s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com$/.test(host)||
    /^objectstorage\.[a-z0-9-]+\.oraclecloud\.com$/.test(host);
  const custom=process.env.JAAS_TRANSCRIPT_HOST?.trim().toLowerCase();
  if(url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&(storage||host===custom))return url;
 }catch{}
 return null;
}
async function download(url){
 const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!response.ok||!response.body)throw Error('Transcript unavailable');
 const stream=response.body.getReader();
 const parts=[];
 let size=0;
 try{
  for(;;){
   const {done,value}=await stream.read();
   if(done)break;
   size+=value.byteLength;
   if(size>maxBytes){
    await stream.cancel();
    throw Error('Transcript too large');
   }
   parts.push(value);
  }
 }finally{stream.releaseLock();}
 return Buffer.concat(parts,size).toString('utf8').trim();
}
function transcriptText(raw){
 if(!/^(?:\{\s*"|\[\s*(?:\{|"|\]))/.test(raw))return raw;
 const value=JSON.parse(raw);
 if(typeof value.transcript==='string')return value.transcript;
 const lines=Array.isArray(value)?value:value.transcript??value.events??value.segments;
 if(!Array.isArray(lines))throw Error('Unsupported transcript');
 return lines.map(line=>{
  if(typeof line==='string')return line;
  const words=line?.text??line?.transcription?.[0]?.text??line?.transcript;
  if(typeof words!=='string')return '';
  const speaker=line.speaker?.display_name??line.participant?.name??line.speaker;
  return typeof speaker==='string'&&speaker?speaker+': '+words:words;
 }).filter(Boolean).join('\n');
}
function transcriptTopics(transcript){
 const lines=transcript.split(/\n+|(?<=[.!?])\s+/u).map(line=>line.trim()).filter(line=>line.length>=18&&/\p{L}/u.test(line));
 const groups=[
  ['Decisões e combinados',/\b(?:decidimos|combinamos|acordamos|aprovado|definimos)\b/i],
  ['Prazos e próximos passos',/\b(?:prazo|entrega|entregar|enviar|amanhã|próxim[oa]s?)\b/i],
  ['Pendências e pontos de atenção',/\b(?:pendente|pendência|risco|problema|bloqueio|falta)\b/i]
 ];
 const seen=new Set();
 const excerpts=items=>items.filter(item=>!seen.has(item)).slice(0,3).map(item=>{
  seen.add(item);
  return item.length>240?item.slice(0,237)+'…':item;
 });
 const topics=groups.map(([title,pattern])=>({title,items:excerpts(lines.filter(line=>pattern.test(line)))})).filter(topic=>topic.items.length);
 if(!topics.length&&lines.length)topics.push({title:'Trechos da conversa',items:excerpts(lines)});
 return topics;
}

export async function videoTranscriptWebhook(req,res){
 if(!roomTranscriptionEnabled())return res.sendStatus(404);
 if(!validSignature(req.get('X-Jaas-Signature'),req.body))return res.sendStatus(403);
 let event;
 try{event=JSON.parse(req.body.toString('utf8'));}catch{return res.sendStatus(400);}
 if(!event||typeof event!=='object')return res.sendStatus(400);
 if(event.eventType!=='TRANSCRIPTION_UPLOADED')return res.sendStatus(204);
 const app=process.env.JAAS_APP_ID?.trim();
 const [eventApp,room,extra]=typeof event.fqn==='string'?event.fqn.split('/'):[];
 const session=event.sessionId;
 if(!app||event.appId!==app||eventApp!==app||extra!==undefined||!/^star90[a-f0-9]{32}$/.test(room||'')||
    typeof session!=='string'||!/^[-a-zA-Z0-9]{1,100}$/.test(session))return res.sendStatus(400);
 // O vínculo fica no histórico mesmo depois que a sala é encerrada.
 const projects=all("SELECT DISTINCT project FROM history WHERE kind='videoCall' AND json_extract(data,'$.room')=? LIMIT 2",room);
 if(projects.length!==1||!projects[0].project)return res.sendStatus(204);
 const {project}=projects[0];
 if(read(project,kind,session))return res.sendStatus(204);
 const url=downloadUrl(event.data?.preAuthenticatedLink);
 if(!url)return res.sendStatus(422);
 try{
  const transcript=transcriptText(await download(url)).trim();
  if(!transcript)return res.sendStatus(422);
  const at=Number.isSafeInteger(event.timestamp)&&Math.abs(event.timestamp)<8.64e15?event.timestamp:Date.now();
  tx(()=>{
   if(!read(project,kind,session))save(project,kind,session,{room,at,transcript,topics:transcriptTopics(transcript)},'JaaS');
  });
  return res.sendStatus(204);
 }catch{
  return res.sendStatus(503);
 }
}
const link=(href,label)=>`<a class="admin-action" href="${esc(href)}">${esc(label)}</a>`;
export const videoTranscriptsLink=req=>link(req.root+path,'Ver transcrições e tópicos da sala STAR 90');
export function videoTranscriptRoutes(router){
 router.get(path,(req,res)=>{
  const root=req.root+path;
  const meetings=list(req.project.id,kind).sort((a,b)=>b.data.at-a.data.at);
  const items=meetings.map(row=>`<li>${link(root+'/'+encodeURIComponent(row.key),dateTime.format(row.data.at))}</li>`).join('');
  const listContent=items?`<ul class="admin-list">${items}</ul>`:'<p>Nenhuma transcrição recebida para esta empresa.</p>';
  res.locals.page('Transcrições da sala STAR 90',companyPage(req,'/reunioes',`<section class="panel admin-panel"><h2>Transcrições da sala STAR 90</h2>${listContent}</section>`));
 });
 router.get(path+'/:session',(req,res)=>{
  const data=read(req.project.id,kind,req.params.session)?.data;
  if(!data)return res.sendStatus(404);
  const topics=data.topics.map(topic=>`<h3>${esc(topic.title)}</h3><ul class="list">${topic.items.map(item=>`<li>${esc(item)}</li>`).join('')}</ul>`).join('');
  const body=`<section class="panel admin-panel"><h2>${esc(dateTime.format(data.at))}</h2>${link(req.root+path,'Voltar para transcrições')}
   <h2>Tópicos da conversa</h2>${topics||'<p>Sem trechos para destacar.</p>'}
   <h2>Transcrição</h2><div class="admin-message">${esc(data.transcript)}</div></section>`;
  res.locals.page('Transcrição da reunião',companyPage(req,'/reunioes',body));
 });
}
