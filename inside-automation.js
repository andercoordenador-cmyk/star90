import {get,run,all} from './db.js';
import {readSdrSettings} from './crm-sdr-settings.js';
import {businessDue} from './inside-sales.js';

export function trigger(workspace,id,event,key,now=Date.now(),platform=''){
 const settings=readSdrSettings(workspace);
 if(!settings?.auto||!settings.inside?.enabled||!settings.inside.rules?.length)return;
 const lead=get(`SELECT p.stage_id,w.timezone FROM crm_lead_pipeline p
  JOIN crm_workspaces w ON w.id=p.workspace_id AND w.active=1
  JOIN crm_sdr_state s ON s.workspace_id=p.workspace_id AND s.lead_id=p.lead_id
  WHERE p.workspace_id=? AND p.lead_id=? AND p.pipeline_id=? AND s.opted_out_at IS NULL`,workspace,id,settings.pipeline);
 if(!lead)return;
 const source=platform||get(`SELECT c.platform FROM crm_sdr_messages m JOIN crm_sdr_channels c
  ON c.workspace_id=m.workspace_id AND c.id=m.channel_id WHERE m.workspace_id=? AND m.lead_id=? AND m.direction='in' ORDER BY m.id DESC LIMIT 1`,workspace,id)?.platform;
 for(const [i,r] of settings.inside.rules.entries()){
  if(r.event!==event||r.stage&&lead.stage_id!==r.stage||r.channel&&source!==r.channel)continue;
  const due=event==='opening'?businessDue(settings,lead.timezone,now,r.minutes):now+r.minutes*60000;
  if(due==null)continue;
  const dedup='rule:'+event+':'+key+':'+i;
  if(r.action==='alert'&&event!=='silent'&&event!=='opening'&&!r.minutes){
   const data=JSON.stringify({note:r.title,rule:dedup});
   run(`INSERT INTO crm_lead_events(workspace_id,lead_id,actor_email,kind,data)
    SELECT ?,?,'Inside Sales IA','inbox',? WHERE NOT EXISTS
    (SELECT 1 FROM crm_lead_events WHERE workspace_id=? AND lead_id=? AND data=?)`,workspace,id,data,workspace,id,data);
  }else run(`INSERT INTO crm_sdr_tasks(workspace_id,lead_id,dedup_key,title,due_at)
    VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING`,workspace,id,dedup,r.action==='alert'?'Alerta · '+r.title:r.title,due);
 }
}

export function overdueRules(now){
 const rows=all(`SELECT t.workspace_id,t.lead_id,t.id FROM crm_sdr_tasks t JOIN crm_sdr_settings k ON k.workspace_id=t.workspace_id
  WHERE t.completed_at IS NULL AND t.due_at<? AND t.dedup_key NOT LIKE 'rule:%'
  AND json_extract(k.data,'$.inside.enabled')=1 AND json_extract(k.data,'$.auto')=1
  AND EXISTS(SELECT 1 FROM json_each(k.data,'$.inside.rules') r WHERE json_extract(r.value,'$.event')='overdue')`,now);
 for(const row of rows)trigger(row.workspace_id,row.lead_id,'overdue',row.id,now);
}
