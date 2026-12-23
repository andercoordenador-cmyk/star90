import {addWindows} from './performance-insights.js';
export {measure} from './performance-insights.js';
import {randomUUID} from 'node:crypto';
import sharp from 'sharp';
import {release,mediaKey,mediaBytes,expose} from './ig-media.js';
import {paused,jobFor,schedulerEnabled,policy,frequency,grace} from './editorial-policy.js';
import {run,get,tx} from './db.js';
import {metaId} from './crm-sdr-meta.js';
import {brand} from './marketing.js';
import {current} from './studio.js';
import {copy,frame,reel} from './studio-render.js';
import {authorized,config,ensure,api,logEvent,publishScope} from './ig-account.js';

export const formats={post:'Imagem',carousel:'Carrossel',reel:'Reel',story0:'Story 1',story1:'Story 2',story2:'Story 3',story3:'Story 4'};
export const enabled=()=>process.env.MARKETING_IG_PUBLISH==='1';
export const postFor=([w,c],id)=>get('SELECT * FROM ig_posts WHERE workspace_id=? AND company_id=? AND id=?',w,c,id);
const address=([w,c],id)=>[w,c,id];
export const preparingMedia=()=>busy;
let busy=false;
function approved(scope,piece){
 const row=current(scope,piece);
 ensure(row?.status==='approved');
 return JSON.parse(row.data);
}
function publisher(scope,job){
 ensure(enabled()&&!paused(scope));
 const plan=jobFor(scope,job.id);
 if(plan){
  const p=policy(scope);
  ensure(schedulerEnabled()&&plan.state==='working'&&plan.mode===p.mode&&plan.account===job.account&&
   plan.actor===scope[2]&&brand([scope[0],scope[1],p.actor])&&brand([scope[0],scope[1],plan.reviewer])&&Date.now()<=plan.due+grace);
 }
 const account=authorized(scope,publishScope);
 ensure(account.account===job.account&&(!plan||account.username===plan.username));
 approved(scope,job.piece);
 return account;
}
export function assetRoute(app){
 app.get('/midia-ig/:key',(req,res)=>{
  try{
   const item=mediaKey(req.params.key);
   ensure(item);
   const job=postFor(item.scope,item.id);
   ensure(['building','waiting','children','ready','sending'].includes(job.status));
   publisher(item.scope,job);
   res.set({'Cache-Control':'private, no-store','X-Robots-Tag':'noindex','Accept-Ranges':'bytes'});
   res.type(item.type);
   if(!req.headers.range)return res.send(mediaBytes(item,0,item.size-1));
   const ranges=req.range(item.size);
   if(!Array.isArray(ranges)||ranges.type!=='bytes'||ranges.length!==1)
    return res.status(416).set('Content-Range','bytes */'+item.size).end();
   const [{start,end}]=ranges;
   res.status(206).set('Content-Range',`bytes ${start}-${end}/${item.size}`).send(mediaBytes(item,start,end));
  }catch{return res.sendStatus(404);}
 });
}
function update(scope,id,from,to,values={}){
 const columns=Object.keys(values).map(k=>k+'=?');
 ensure(run(`UPDATE ig_posts SET status=?${columns.length?','+columns.join(','):''}
 WHERE workspace_id=? AND company_id=? AND id=? AND status=?`,to,...Object.values(values),...address(scope,id),from).changes);
}
async function create(scope,job,params){
 const a=publisher(scope,job);
 ensure(['building','children'].includes(postFor(scope,job.id).status));
 const result=await api(a.token,a.account+'/media',params);
 ensure(metaId(result.id));
 return result.id;
}
export async function prepare(scope,body,plan){
 const [w,c,email]=scope;
 const a=authorized(scope,publishScope);
 const format=body.format;
 ensure(enabled()&&!paused(scope)&&!busy&&typeof format==='string'&&Object.hasOwn(formats,format)&&
  a.revision===body.revision&&body.confirm==='yes'&&['yes','no'].includes(body.ai));
 const story=format.startsWith('story');
 ensure(!story||a.kind==='BUSINESS');
 const d=approved(scope,body.piece),id=plan?.id??randomUUID(),now=Date.now();
 tx(()=>{
  if(plan){
   const entry=jobFor(scope,id);
   ensure(entry?.lease===plan.lease&&entry.state==='working'&&entry.account===a.account&&entry.piece===body.piece&&entry.format===format);
  }else ensure(!get("SELECT 1 FROM editorial_jobs WHERE workspace_id=? AND company_id=? AND piece=? AND format=? AND state IN ('pending','queued','working')",w,c,body.piece,format));
  ensure(get('SELECT count(*) AS n FROM ig_posts WHERE account=? AND created>?',a.account,now-86400000).n<10);
  run(`INSERT INTO ig_posts(workspace_id,company_id,id,piece,account,format,actor,created,status,ai)
   VALUES(?,?,?,?,?,?,?,?,'building',?)`,w,c,id,body.piece,a.account,format,email,now,Number(body.ai==='yes'));
  logEvent(scope,'prepare',a.account,id);
 });
 busy=true;
 try{
  const job=postFor(scope,id);
  const children=[];
  let container=null;
  const common={is_ai_generated:String(Boolean(job.ai))};
  if(!story)common.caption=copy(d).caption;
  if(format==='reel'){
   const video_url=expose(scope,id,await reel(d),'video/mp4');
   container=await create(scope,job,{...common,media_type:'REELS',video_url});
  }else{
   for(let i=0;i<(format==='carousel'?4:1);i++){
    const image=await frame(d,story?Number(format.at(-1)):i,story?'story':format==='post'?'post':'slide');
    const image_url=expose(scope,id,await sharp(image).jpeg({quality:93}).toBuffer(),'image/jpeg');
    if(format==='carousel')children.push(await create(scope,job,{image_url,is_carousel_item:'true'}));
    else container=await create(scope,job,{...common,image_url,...(story?{media_type:'STORIES'}:{})});
   }
  }
  update(scope,id,'building',container?'waiting':'children',{container,children:JSON.stringify(children)});
  return id;
 }catch{
  release(id);
  if(postFor(scope,id)?.status==='building')update(scope,id,'building','failed',{reason:'prepare'});
  throw Error('Falha no preparo');
 }finally{busy=false;}
}
export function cancel(scope,id){
 const job=postFor(scope,id);
 ensure(brand(scope));
 ensure(['waiting','children','ready','building'].includes(job?.status));
 update(scope,id,job.status,'cancelled');
 release(id);
 logEvent(scope,'cancel',job.account,id);
}
export async function check(scope,id){
 const job=postFor(scope,id);
 ensure(['children','waiting','uncertain','sending'].includes(job?.status));
 const reconciling=['uncertain','sending'].includes(job.status);
 const a=reconciling?authorized(scope,publishScope):publisher(scope,job);
 ensure(a.account===job.account&&(!reconciling||Date.now()-job.checked>=60000));
 const stamp=Date.now();
 ensure(run(`UPDATE ig_posts SET checked=?,attempts=attempts+1 WHERE workspace_id=? AND company_id=? AND id=?
  AND status=? AND attempts<5 AND (checked IS NULL OR checked<=?)`,stamp,...address(scope,id),job.status,stamp-60000).changes);
 const ids=job.container?[job.container]:JSON.parse(job.children);
 const results=await Promise.all(ids.map(i=>api(a.token,i+'?fields=status_code')));
 const codes=results.map(r=>r.status_code);
 if(reconciling){
  if(codes[0]==='PUBLISHED')tx(()=>{
   update(scope,id,job.status,'confirmed');
   run("UPDATE editorial_jobs SET state='published',updated=?,note='Confirmação remota sem ID recuperado' WHERE workspace_id=? AND company_id=? AND id=? AND state='uncertain'",Date.now(),...address(scope,id));
  });
  else if(job.status==='sending')update(scope,id,'sending','uncertain');
  return;
 }
 if(codes.some(code=>['ERROR','EXPIRED'].includes(code))){
  update(scope,id,job.status,'failed',{reason:'container'});
  release(id);
 }else if(codes.every(code=>code==='FINISHED')){
  if(job.container)update(scope,id,'waiting','ready');
  else{
   const d=approved(scope,job.piece);
   const container=await create(scope,job,{media_type:'CAROUSEL',children:ids.join(','),caption:copy(d).caption,is_ai_generated:String(Boolean(job.ai))});
   update(scope,id,'children','waiting',{container,attempts:0,checked:null});
  }
 }
}
export async function publish(scope,id,body,lease){
 const job=postFor(scope,id);
 ensure(job?.status==='ready'&&body.confirm==='yes'&&job.created>Date.now()-86400000);
 const a=publisher(scope,job);
 ensure(!job.format.startsWith('story')||a.kind==='BUSINESS');
 ensure(a.revision===body.revision&&body.username===a.username);
 tx(()=>{
  const entry=jobFor(scope,id);
  if(entry)ensure(lease&&entry.lease===lease&&entry.lease_until>Date.now()&&Date.now()>=entry.due&&entry.state==='working');
  ensure(!paused(scope)&&frequency(scope,job.account,Date.now()));
  update(scope,id,'ready','sending',{checked:Date.now(),attempts:0});
  logEvent(scope,'send',job.account,id);
 });
 try{
  const result=await api(a.token,a.account+'/media_publish',{creation_id:job.container});
  ensure(metaId(result.id));
  tx(()=>{
   const published=Date.now();
   update(scope,id,'sending','published',{media:result.id,published});
   addWindows(scope,id,published);
   logEvent(scope,'published',job.account,id);
  });
 }catch{
  if(postFor(scope,id).status==='sending')update(scope,id,'sending','uncertain',{reason:'unknown'});
  throw Error('Envio não confirmado');
 }finally{release(id);}
}
