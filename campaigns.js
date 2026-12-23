import {randomUUID,createHash} from 'node:crypto';
import {z} from 'zod';
import {all,get,run,tx} from './db.js';
import {brand} from './marketing.js';
import {current} from './studio.js';
import {crmEnabled} from './crm-enabled.js';
import {paused,zoneOf} from './editorial-policy.js';
import {sdrPipeline,readSdrSettings} from './crm-sdr-settings.js';
import {trigger} from './inside-automation.js';
import {localDay,priorities,recordLeadEvent} from './crm-lead-data.js';

const tag=z.string().trim().min(1).max(100);
const config=z.object({piece:z.uuid(),pipeline:tag,title:tag,source:tag,medium:tag,
 privacy:z.url({protocol:/^https$/}).max(300),spend:z.string().regex(/^(?:\d{1,9}(?:[.,]\d{1,2})?)?$/)});
export const contact=z.object({name:tag,company:z.string().trim().max(100).default(''),
 email:z.string().trim().toLowerCase().email().max(254),phone:z.string().trim().max(30).default(''),
 consent:z.literal('yes'),website:z.literal('')});
export const captureEnabled=()=>crmEnabled&&process.env.MARKETING_CAPTURE==='1';
function entry(w,p){
 const first=p===sdrPipeline?readSdrSettings(w)?.entry:null;
 return get(`SELECT s.id FROM crm_pipeline_stages s JOIN crm_pipelines p
 ON p.workspace_id=s.workspace_id AND p.id=s.pipeline_id
 WHERE s.workspace_id=? AND s.pipeline_id=? AND s.kind='open' AND s.archived_at IS NULL
 AND p.archived_at IS NULL ORDER BY CASE WHEN s.id=? THEN 0 ELSE 1 END,s.position LIMIT 1`,w,p,first??'');
}
export function createCampaign(scope,body){
 const a=config.safeParse(body);
 if(!a.success||!crmEnabled)return;
 const {piece,pipeline,title,source,medium,privacy,spend}=a.data;
 const [w,c,email]=scope,id=randomUUID();
 return tx(()=>{
  if(current(scope,piece)?.status!=='approved'||!entry(w,pipeline))return;
  run(`INSERT INTO marketing_campaigns(workspace_id,company_id,id,piece,pipeline_id,actor,title,source,medium,privacy,spend,created)
   VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,w,c,id,piece,pipeline,email,title,source,medium,privacy,
   spend?Math.round(Number(spend.replace(',','.'))*100):null,Date.now());
  return id;
 });
}
export function landing(id){
 if(!captureEnabled()||!z.uuid().safeParse(id).success)return;
 const row=get('SELECT * FROM marketing_campaigns WHERE id=? AND stopped IS NULL',id);
 if(!row)return;
 const scope=[row.workspace_id,row.company_id,row.actor];
 const piece=current(scope,row.piece),stage=entry(scope[0],row.pipeline_id);
 if(piece?.status==='approved'&&stage&&!paused(scope))return {row,stage,data:JSON.parse(piece.data)};
}
export function capture(id,body){
 const parsed=contact.safeParse(body);
 if(!parsed.success)return false;
 return tx(()=>{
  const page=landing(id);
  if(!page)return false;
  const {row,stage}=page,{workspace_id:w,company_id:c,pipeline_id:p}=row;
  const {name,company,email,phone}=parsed.data;
  const key=createHash('sha256').update(JSON.stringify([w,c,email])).digest('hex');
  if(get('SELECT 1 FROM marketing_attribution WHERE workspace_id=? AND company_id=? AND identity_key=?',w,c,key))return true;
  const lead=randomUUID(),now=Date.now();
  run('INSERT INTO leads(id,data) VALUES(?,?)',lead,JSON.stringify({name,company,email,phone,source:'campanha'}));
  run(`INSERT INTO crm_lead_pipeline(workspace_id,lead_id,pipeline_id,stage_id,owner_email,stage_since)
   VALUES(?,?,?,?,?,CURRENT_TIMESTAMP)`,w,lead,p,stage.id,row.actor);
  run('INSERT INTO marketing_attribution VALUES(?,?,?,?,?,?)',w,c,id,lead,key,now);
  recordLeadEvent(w,lead,'Marketing','edited',{note:`${page.data.brand} · ${row.title} · ${row.source} / ${row.medium} · contato solicitado`,campaign:id});
  if(p===sdrPipeline){
   run("INSERT INTO crm_sdr_state(workspace_id,lead_id,mode) VALUES(?,?,'human')",w,lead);
   trigger(w,lead,'lead',lead,now,'site');
  }
  return true;
 });
}

export const milestones={mql:'Qualificação confirmada (MQL)',sql:'Aceite comercial (SQL)',aftercare:'Pós-venda realizado'};
export function journey(scope,only=null){
 if(!crmEnabled||!brand(scope))return [];
 const [w,c]=scope,now=Date.now(),day=localDay(now,zoneOf(scope));
 const rows=all(`SELECT a.campaign,p.*,l.created,s.name AS stage_name,s.kind AS stage_kind,
 d.qualified_at,d.first_reply_at,b.first_hours,b.proposal_hours,b.idle_hours,b.proposal_stage,
 max(e.kind='contact') AS contacted,
 max(json_extract(e.data,'$.milestone')='mql') AS marked,
 max(json_extract(e.data,'$.milestone')='sql') AS accepted_sql,
 max(e.kind='stage' AND json_extract(e.data,'$.toId')=coalesce(b.proposal_stage,'proposal')) AS proposed,
 max(e.kind='stage' AND json_extract(e.data,'$.toId')='negotiation') AS negotiated,
 max(CASE WHEN json_extract(e.data,'$.milestone')='aftercare' THEN e.id ELSE 0 END) AS care,
 max(CASE WHEN e.kind='stage' THEN e.id ELSE 0 END) AS moved
 FROM marketing_attribution a JOIN crm_lead_pipeline p USING(workspace_id,lead_id)
 JOIN leads l ON l.id=p.lead_id JOIN crm_pipeline_stages s ON s.workspace_id=p.workspace_id
 AND s.pipeline_id=p.pipeline_id AND s.id=p.stage_id
 LEFT JOIN crm_sdr_state d ON d.workspace_id=p.workspace_id AND d.lead_id=p.lead_id
 LEFT JOIN crm_pipeline_lead_limits b ON b.workspace_id=p.workspace_id AND b.pipeline_id=p.pipeline_id
 LEFT JOIN crm_lead_events e ON e.workspace_id=p.workspace_id AND e.lead_id=p.lead_id
 WHERE a.workspace_id=? AND a.company_id=? AND (? IS NULL OR p.lead_id=?)
 GROUP BY p.lead_id ORDER BY a.accepted DESC`,w,c,only,only);
 return rows.map(r=>{
  const won=r.stage_kind==='won',lost=r.stage_kind==='lost';
  const attended=!!(r.contacted||r.last_contact_at||r.first_reply_at);
  const alerts=priorities(r,r.first_hours==null?{first_hours:24,proposal_hours:72,idle_hours:168,proposal_stage:null}:r,day,now);
  if(attended)delete alerts.first;
  return {...r,won,lost,attended,alerts,mql:!!(r.marked||r.qualified_at),sql:!!r.accepted_sql,
   proposal:!!(r.proposed||r.proposal_at||r.stage_id===(r.proposal_stage??'proposal')),
   negotiation:!!r.negotiated||r.stage_id==='negotiation',aftercare:won&&r.care>r.moved};
 });
}
export function mark(scope,id,key,note){
 if(!z.uuid().safeParse(id).success||!Object.hasOwn(milestones,key)||!tag.safeParse(note).success)return false;
 return tx(()=>{
  const [r]=journey(scope,id);
  if(!r||r[key]||(key==='aftercare'?!r.won:r.lost||key==='sql'&&!r.mql))return false;
  recordLeadEvent(scope[0],id,scope[2],'inbox',{milestone:key,note:milestones[key]+' · '+note.trim()});
  return true;
 });
}
export function totals(rows){
 const count=k=>rows.filter(r=>r[k]).length,wins=rows.filter(r=>r.won);
 return {leads:rows.length,...Object.fromEntries(['mql','sql','attended','proposal','negotiation','won','lost','aftercare'].map(k=>[k,count(k)])),
  value:wins.some(r=>r.final_cents==null)?null:wins.reduce((sum,r)=>sum+r.final_cents,0),
  late:rows.filter(r=>r.alerts.first).length,follow:rows.filter(r=>r.alerts.overdue||r.alerts.proposal).length};
}
