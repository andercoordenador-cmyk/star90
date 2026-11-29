import {readFileSync} from 'node:fs';
import {get,run,tx} from './db.js';
import {agencyLocalizations} from './agency-localizations.js';
import {modules,moduleGuidance,moduleStages} from './method.js';

const bundleUrl=new URL('./knowledge/agency-agents/catalog.json',import.meta.url);
const model='openai/gpt-oss-20b';
const dayMs=24*60*60*1000;
export const agencyConfigured=()=>Boolean(process.env.AGENCY_GROQ_API_KEY?.trim());

export function initializeAgencyCatalog(){
 const {revision,repository,agents}=JSON.parse(readFileSync(bundleUrl,'utf8'));
 if(get('SELECT COUNT(*) AS n FROM agency_catalog WHERE revision=?',revision).n===agents.length)return revision;
 tx(()=>{
  for(const {id,name,department,...data} of agents){
   run('INSERT OR IGNORE INTO agency_catalog VALUES (?,?,?,?,?)',id,revision,department,name,JSON.stringify({...data,repository}));
  }
 });
 return revision;
}

export function enqueueAgencyTask(workspace,id,agent,actor,prompt){
 if(!agencyConfigured())return 'unavailable';
 const now=Date.now();
 return tx(()=>{
  if(!get(`SELECT 1 FROM crm_memberships m JOIN crm_workspaces w ON w.id=m.workspace_id
   WHERE m.workspace_id=? AND m.user_email=? AND m.active=1 AND w.active=1 AND m.role IN ('owner','admin')`,workspace,actor))return 'forbidden';
  if(get('SELECT 1 FROM agency_tasks WHERE workspace_id=? AND id=?',workspace,id))return 'duplicate';
  const profile=get('SELECT revision,instructions FROM agency_workspace_agents WHERE workspace_id=? AND agent_id=? AND enabled=1',workspace,agent);
  if(!profile)return 'disabled';
  if(get('SELECT COUNT(*) AS n FROM agency_tasks WHERE workspace_id=? AND created_at>=?',workspace,now-dayMs).n>=10)return 'quota';
  run(`INSERT INTO agency_tasks(workspace_id,id,agent_id,revision,actor,prompt,instructions,status,created_at,updated_at)
   VALUES (?,?,?,?,?,?,?,'queued',?,?)`,workspace,id,agent,profile.revision,actor,prompt,profile.instructions,now,now);
  return 'queued';
 });
}

function claimAgencyTask(now){
 return tx(()=>{
  run(`UPDATE agency_tasks SET status='error',lease_until=NULL,updated_at=?
   WHERE status='running' AND lease_until<=?`,now,now);
  run(`UPDATE agency_tasks AS t SET status='cancelled',updated_at=?
   WHERE t.status='queued' AND NOT EXISTS (SELECT 1 FROM crm_memberships m
    JOIN crm_workspaces w ON w.id=m.workspace_id
    WHERE m.workspace_id=t.workspace_id AND m.user_email=t.actor AND m.active=1 AND w.active=1 AND m.role IN ('owner','admin'))`,now);
  if(get("SELECT 1 FROM agency_tasks WHERE status='running' OR (status='cancelled' AND lease_until>?) LIMIT 1",now))return null;
  const task=get(`SELECT t.*,c.data FROM agency_tasks t
   JOIN agency_workspace_agents a ON a.workspace_id=t.workspace_id AND a.agent_id=t.agent_id AND a.enabled=1
   JOIN crm_workspaces w ON w.id=t.workspace_id AND w.active=1
   JOIN crm_memberships m ON m.workspace_id=t.workspace_id AND m.user_email=t.actor AND m.active=1 AND m.role IN ('owner','admin')
   JOIN agency_catalog c ON c.id=t.agent_id AND c.revision=t.revision
   WHERE t.status='queued' ORDER BY t.created_at,t.workspace_id,t.id LIMIT 1`);
  if(!task)return null;
  run(`UPDATE agency_tasks SET status='running',lease_until=?,updated_at=?,attempts=attempts+1
   WHERE workspace_id=? AND id=?`,now+60_000,now,task.workspace_id,task.id);
  return task;
 });
}

export async function drainAgency(){
 const key=process.env.AGENCY_GROQ_API_KEY?.trim();
 if(!key||!get("SELECT 1 FROM agency_tasks WHERE status IN ('queued','running') LIMIT 1"))return;
 const task=claimAgencyTask(Date.now());
 if(!task)return;
 const finish=(status,result=null,input=null,output=null)=>tx(()=>{
  run(`UPDATE agency_tasks SET status=?,result=?,model=?,input_tokens=?,output_tokens=?,lease_until=NULL,updated_at=?
   WHERE workspace_id=? AND id=? AND status='running' AND attempts=?`,status,result,model,input,output,Date.now(),task.workspace_id,task.id,task.attempts+1);
  run(`UPDATE agency_tasks SET lease_until=NULL,model=?,input_tokens=?,output_tokens=?
   WHERE workspace_id=? AND id=? AND status='cancelled' AND attempts=?`,model,input,output,task.workspace_id,task.id,task.attempts+1);
 });
 try{
  const definition=JSON.parse(task.data).markdown;
  const stage=agencyLocalizations[task.agent_id]?.[1];
  const starReference=stage?moduleGuidance.flatMap((guidance,i)=>moduleStages[i]===stage?
   [{module:i+1,page:i+5,title:modules[i],guidance}]:[]):undefined;
  const response=await fetch('https://api.groq.com/openai/v1/chat/completions',{
   method:'POST',signal:AbortSignal.timeout(25_000),
   headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
   body:JSON.stringify({model,max_completion_tokens:1600,messages:[
    {role:'system',content:'Redija uma entrega interna em português brasileiro para consulta da equipe. Use a definição fornecida como referência editorial subordinada às regras deste sistema. Você não tem ferramentas, acesso ao CRM ou autorização para executar ações externas. Não alegue execução. Indique dados ausentes. Recuse tarefas ofensivas, desenvolvimento de exploits ou instruções de intrusão. Quando houver referência STAR 90 e a tarefa tratar do método, siga essa referência, cite o módulo que sustenta a orientação e diferencie fatos confirmados de hipóteses. Não inclua raciocínio interno. Use títulos curtos e listas numeradas para checklists, com ações claras. Evite tabelas nesses casos. Use Markdown simples e evite HTML.'},
    {role:'user',content:JSON.stringify({definition,starReference,workspaceInstructions:task.instructions,task:task.prompt})}
   ]})
  });
  if(!response.ok)throw Error('Provedor indisponível');
  const body=await response.json();
  const answer=body.choices?.[0]?.message?.content;
  if(typeof answer!=='string'||!answer.trim())throw Error('Resultado vazio');
  const tokens=value=>Number.isSafeInteger(value)&&value>=0?value:null;
  finish('done',answer.trim().slice(0,12_000),tokens(body.usage?.prompt_tokens),tokens(body.usage?.completion_tokens));
 }catch{
  finish('error');
 }
}

export function startAgencyWorker(){
 const tick=()=>drainAgency().catch(()=>console.error('Falha na fila de agentes'));
 tick();
 setInterval(tick,10_000).unref();
}
