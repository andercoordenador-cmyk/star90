import {randomUUID} from 'node:crypto';
import {get,run,tx,all} from './db.js';
import {brand} from './marketing.js';
import {metaId} from './crm-sdr-meta.js';
import {authorized,api,ensure,insightScope,logEvent} from './ig-account.js';
import {paused,minute} from './editorial-policy.js';

export const horizons={24:'24 h',72:'72 h',168:'7 dias',720:'30 dias'};
export const labels={views:'Visualizações',reach:'Alcance estimado',total_interactions:'Interações',likes:'Curtidas',
 comments:'Comentários',saved:'Salvamentos',shares:'Compartilhamentos',follows:'Novos seguidores atribuídos',
 reels_skip_rate:'Pulos em 3 s (%)',ig_reels_avg_watch_time:'Tempo médio assistido (ms)'};
const hour=60*minute;
export const tolerance=2*hour;
export const configured=()=>process.env.MARKETING_INSIGHTS==='1';
export const settings=([w,c])=>get('SELECT * FROM performance_settings WHERE workspace_id=? AND company_id=?',w,c);
export function metricNames(format){
 const names=['views','reach','total_interactions','shares'];
 if(!format.startsWith('story'))names.push('likes','comments','saved');
 if(format==='reel')names.push('reels_skip_rate','ig_reels_avg_watch_time');
 else names.push('follows');
 return names;
}
export function enableInsights(scope,enabled){
 const [w,c,email]=scope;
 ensure(brand(scope));
 tx(()=>{
  if(enabled){
   const a=authorized(scope,insightScope);
   run('INSERT OR REPLACE INTO performance_settings VALUES(?,?,?,?,1,?)',w,c,a.account,email,Date.now());
  }else run('UPDATE performance_settings SET enabled=0,updated=? WHERE workspace_id=? AND company_id=?',Date.now(),w,c);
  logEvent(scope,enabled?'insights-on':'insights-off');
 });
}
export function addWindows([w,c],id,stamp){
 for(const hours of Object.keys(horizons).map(Number)){
  const due=stamp+hours*hour;
  run(`INSERT OR IGNORE INTO performance_windows(workspace_id,company_id,post,hours,due,state)
  VALUES(?,?,?,?,?,?)`,w,c,id,hours,due,Date.now()>=due+tolerance?'missed':'pending');
 }
}
function ongoing(scope,account){
 const s=settings(scope);
 return configured()&&!paused(scope)&&s?.enabled&&s.actor===scope[2]&&s.account===account;
}
export async function measure(scope,id,window=null){
 const [w,c,email]=scope;
 const job=get('SELECT * FROM ig_posts WHERE workspace_id=? AND company_id=? AND id=?',w,c,id);
 const a=authorized(scope,insightScope);
 ensure(job?.account===a.account&&job.status==='published'&&metaId(job.media));
 const validate=()=>{
  authorized(scope,insightScope,a.revision);
  if(window)ensure(ongoing(scope,a.account)&&Date.now()>=window.due&&Date.now()<window.due+tolerance);
 };
 const metrics={},names=metricNames(job.format);
 for(const name of names){
  validate();
  try{
   const {data}=await api(a.token,job.media+'/insights?metric='+name);
   const item=data.find(m=>m.name===name&&(!m.period||m.period==='lifetime'));
   const value=item?.values?.[0]?.value??item?.total_value?.value;
   if(Number.isFinite(value)&&value>=0)metrics[name]=value;
  }catch{continue;}
 }
 const measured=Date.now();
 ensure(Object.keys(metrics).length);
 tx(()=>{
  validate();
  const json=JSON.stringify(metrics);
  if(window){
   const state=Object.keys(metrics).length===names.length?'complete':'partial';
   ensure(run(`UPDATE performance_windows SET state=?,metrics=?,measured=?,lease=NULL
    WHERE workspace_id=? AND company_id=? AND post=? AND hours=? AND lease=? AND state='fetching'`,
    state,json,measured,w,c,id,window.hours,window.lease).changes);
  }
  run('INSERT INTO performance_readings VALUES(?,?,?,?,?,?,?,?)',w,c,id,randomUUID(),email,measured,window?.hours??null,json);
  run(`UPDATE ig_posts SET metrics=?,measured=? WHERE workspace_id=? AND company_id=? AND id=? AND status='published'
   AND coalesce(measured,0)<=?`,json,measured,w,c,id,measured);
  logEvent(scope,'insights',a.account,id);
 });
 return metrics;
}
function claim(){
 const now=Date.now();
 return tx(()=>{
  run(`UPDATE performance_windows SET state='missed',lease=NULL WHERE state IN ('fetching','pending') AND due<=?`,now-tolerance);
  run("UPDATE performance_windows SET state='unavailable',lease=NULL WHERE state='fetching' AND attempts>=3 AND retry<=?",now);
  const rows=all(`SELECT v.*,s.actor FROM performance_windows v JOIN ig_posts p
   ON p.workspace_id=v.workspace_id AND p.company_id=v.company_id AND p.id=v.post
   JOIN performance_settings s ON s.workspace_id=p.workspace_id AND s.company_id=p.company_id AND s.account=p.account
   LEFT JOIN editorial_policy e ON e.workspace_id=p.workspace_id AND e.company_id=p.company_id
   WHERE s.enabled=1 AND coalesce(e.paused,0)=0 AND p.status='published' AND v.state IN ('pending','fetching')
   AND v.due<=? AND v.retry<=? ORDER BY v.due LIMIT 1`,now,now);
  const row=rows[0];
  if(!row)return;
  const scope=[row.workspace_id,row.company_id,row.actor];
  if(!ongoing(scope,settings(scope).account))return;
  const lease=randomUUID();
  if(!run(`UPDATE performance_windows SET state='fetching',lease=?,retry=?,attempts=attempts+1
    WHERE workspace_id=? AND company_id=? AND post=? AND hours=? AND retry<=?`,
    lease,now+5*minute,...scope.slice(0,2),row.post,row.hours,now).changes)return;
  return {...row,lease,scope};
 });
}
export async function tickPerformance(){
 if(!configured())return;
 for(let i=0;i<5;i++){
  const row=claim();
  if(!row)return;
  try{await measure(row.scope,row.post,row);}catch{
   run(`UPDATE performance_windows SET state=CASE WHEN attempts>=3 THEN 'unavailable' ELSE 'pending' END,
    lease=NULL,retry=? WHERE workspace_id=? AND company_id=? AND post=? AND hours=? AND lease=?`,
    Date.now()+15*minute,row.workspace_id,row.company_id,row.post,row.hours,row.lease);
  }
 }
}
export function startPerformance(){
 if(!configured())return;
 const loop=()=>tickPerformance().catch(()=>console.error('Falha ao coletar indicadores')).finally(()=>setTimeout(loop,5*minute).unref());
 loop();
}
