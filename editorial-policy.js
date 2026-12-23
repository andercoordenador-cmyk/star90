import {get,run} from './db.js';

export const minute=60000,day=1440*minute,lead=10*minute,grace=10*minute;
export const modes={manual:'Manual',semi:'Semiautomático',auto:'Automático'};
export const policy=([w,c])=>get('SELECT * FROM editorial_policy WHERE workspace_id=? AND company_id=?',w,c)
 ??{mode:'manual',daily:3,gap:60,preferred:'10:00',paused:0,renew:0};
export const operator=email=>!!email&&(process.env.MARKETING_OPERATORS||'').split(',').map(s=>s.trim()).includes(email);
export const serverPause=()=>process.env.MARKETING_PAUSED==='1';
export const switchPaused=()=>!!get('SELECT paused FROM editorial_switch WHERE id=1')?.paused;
export const globalPause=()=>serverPause()||switchPaused();
export const paused=scope=>globalPause()||!!policy(scope).paused;
export const schedulerEnabled=()=>process.env.MARKETING_SCHEDULER==='1';
export const jobFor=([w,c],id)=>get('SELECT * FROM editorial_jobs WHERE workspace_id=? AND company_id=? AND id=?',w,c,id);
export const zoneOf=([w])=>get('SELECT timezone FROM crm_workspaces WHERE id=?',w).timezone;
export function localTime(stamp,zone){
 const f=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 return f.format(stamp).replace(' ','T');
}
export function fromLocal(text,zone){
 if(typeof text!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(text))return NaN;
 const utc=Date.parse(text+'Z');
 if(!Number.isFinite(utc))return NaN;
 const candidates=new Set();
 for(const sample of [utc-day,utc,utc+day]){
  const t=utc+sample-Date.parse(localTime(sample,zone)+'Z');
  if(localTime(t,zone)===text)candidates.add(t);
 }
 return candidates.size===1?[...candidates][0]:NaN;
}
export function frequency(scope,account,now){
 const limit=policy(scope);
 if(!limit.actor)return true;
 const recent=get(`SELECT count(*) AS n,max(coalesce(published,checked,created)) AS last
 FROM ig_posts WHERE account=? AND status IN ('sending','published','confirmed','uncertain')
 AND coalesce(published,checked,created)>?`,account,now-day);
 return recent.n<limit.daily&&(!recent.last||recent.last<=now-limit.gap*minute);
}
export function haltJobs([w,c],state,note,now=Date.now()){
 run(`UPDATE ig_posts SET status='cancelled' WHERE workspace_id=? AND company_id=?
 AND status IN ('building','children','waiting','ready') AND id IN
 (SELECT id FROM editorial_jobs WHERE workspace_id=? AND company_id=? AND state='working')`,w,c,w,c);
 run(`UPDATE editorial_jobs SET state=?,note=?,updated=?,lease=NULL,lease_until=NULL
 WHERE workspace_id=? AND company_id=? AND state IN ('pending','queued','working')
 AND NOT EXISTS(SELECT 1 FROM ig_posts p WHERE p.id=editorial_jobs.id AND p.status IN ('sending','published','confirmed','uncertain'))`,state,note,now,w,c);
}
