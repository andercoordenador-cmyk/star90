import {renderAgencyTask,taskDateTime,taskPending,taskProgress,taskStatus,taskTabs} from './agency-task-view.js';
import {randomUUID} from 'node:crypto';
import {all,get,run,tx} from './db.js';
import {agencyConfigured,enqueueAgencyTask} from './agency-engine.js';
import {manager} from './crm-lead-data.js';
import {area,button,esc} from './view.js';

const path='/admin/crm/agentes';
const labels={queued:'Na fila',running:'Trabalhando',review:'Concluído',done:'Concluído',rejected:'Reprovado',error:'Erro',cancelled:'Cancelado'};
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const url=(workspace,suffix='',params={})=>path+suffix+'?'+new URLSearchParams({workspace,...params});
const link=(href,label)=>`<a class="admin-action" href="${esc(href)}">${esc(label)}</a>`;
const page=(res,title,html)=>res.locals.page(title,`<section class="admin-content"><div class="wrap"><h1>${esc(title)}</h1>${html}</div></section>`);
const plain=(value,max)=>typeof value==='string'&&value.trim().length<=max?value.trim():null;
const catalog=(id,revision)=>get('SELECT * FROM agency_catalog WHERE id=? AND revision=?',id,revision);

export function agencyRoutes(app,revision){
 app.use(path,(req,res,next)=>manager(req.crmWorkspace.role)?next():res.sendStatus(403));
 app.get(path,(req,res)=>{
  const ws=req.crmWorkspace.id;
  const search=plain(req.query.q,120)||'';
  const dept=plain(req.query.departamento,40)||'';
  const statuses=['enabled','disabled'];
  const status=statuses.includes(req.query.status)?req.query.status:'';
  const offset=Math.min(10000,Math.max(0,Number.parseInt(req.query.pagina,10)||0))*12;
  const departments=all("SELECT DISTINCT department,json_extract(data,'$.departmentName') AS name FROM agency_catalog WHERE revision=? ORDER BY name",revision);
  const entries=all(`SELECT c.id,c.name,a.enabled,json_extract(c.data,'$.description') AS description,
   json_extract(c.data,'$.specialty') AS specialty,json_extract(c.data,'$.departmentName') AS departmentName,
   json_extract(c.data,'$.avatar') AS avatar
   FROM agency_catalog c LEFT JOIN agency_workspace_agents a ON a.workspace_id=? AND a.agent_id=c.id
   WHERE c.revision=? AND (?='' OR c.department=?) AND instr(lower(c.name||' '||json_extract(c.data,'$.specialty')),lower(?))>0
   AND (?='' OR COALESCE(a.enabled,0)=?) ORDER BY c.department,c.name LIMIT 13 OFFSET ?`,
   ws,revision,dept,dept,search,status,status==='enabled'?1:0,offset);
  const href=entry=>url(ws,'/catalogo/'+entry.id);
  const counts=all("SELECT CASE WHEN status='review' THEN 'done' ELSE status END AS status,COUNT(*) AS n FROM agency_tasks WHERE workspace_id=? GROUP BY 1",ws);
  const tasks=all(`SELECT t.id,t.status,c.name FROM agency_tasks t JOIN agency_catalog c
   ON c.id=t.agent_id AND c.revision=t.revision WHERE t.workspace_id=? ORDER BY t.created_at DESC,t.id LIMIT 12`,ws);
  const filter=`<form method="get" action="${path}" class="admin-filters"><input type="hidden" name="workspace" value="${esc(ws)}">
   <label>Buscar agente<input name="q" value="${esc(search)}" maxlength="120"></label><label>Departamento<select name="departamento">
   <option value="">Todos</option>${departments.map(d=>`<option value="${esc(d.department)}"${dept===d.department?' selected':''}>${esc(d.name)}</option>`).join('')}</select></label>
   <label>Status<select name="status"><option value="">Todos</option>${statuses.map(key=>`<option value="${key}"${status===key?' selected':''}>${key==='enabled'?'Habilitado':'Desativado'}</option>`).join('')}</select></label>${button('Filtrar')}</form>`;
  const paging={q:search,departamento:dept,status};
  const cards=entries.slice(0,12).map(a=>`<article class="panel"><h3>${esc(a.avatar||'')} ${link(href(a),a.name)}</h3>
   <p>${esc(a.departmentName)} · ${esc(a.specialty)} · ${a.enabled?'Habilitado':'Desativado'}</p><p>${esc(a.description)}</p></article>`).join('');
  page(res,'Biblioteca de Agentes IA',`<p>Agency Agents · Commit <code>${esc(revision.slice(0,12))}</code> · Licença MIT</p>
   <p>${agencyConfigured()?'Execução interna disponível.':'Configure AGENCY_GROQ_API_KEY para executar tarefas.'}</p>${filter}
   <div class="grid three">${cards||'<p>Nenhum agente encontrado.</p>'}</div>
   <nav aria-label="Paginação">${offset?link(url(ws,'',{...paging,pagina:offset/12-1}),'Anterior'):''}
   ${entries.length>12?link(url(ws,'',{...paging,pagina:offset/12+1}),'Próxima'):''}</nav>
   <section class="panel"><h2>Tarefas da empresa</h2>
   <p>${counts.map(row=>esc(labels[row.status]+': '+row.n)).join(' · ')||'Nenhuma tarefa registrada.'}</p>
   <ul>${tasks.map(t=>`<li>${link(url(ws,'/tarefas/'+t.id),t.name)} · ${esc(labels[t.status])}</li>`).join('')}</ul>
   ${res.locals.form(url(ws,'/pausar'),button('Pausar todos os agentes'),'')}</section>`);
 });
 app.get(path+'/catalogo/:id',(req,res)=>{
  const ws=req.crmWorkspace.id,id=req.params.id;
  const profile=get('SELECT * FROM agency_workspace_agents WHERE workspace_id=? AND agent_id=?',ws,id);
  const agent=catalog(id,profile?.revision||revision);
  if(!agent)return res.sendStatus(404);
  const data=JSON.parse(agent.data);
  const settings=res.locals.form(url(ws,'/catalogo/'+id),area('instructions','Instruções da empresa',profile?.instructions||'',false)+
   `<label>Status<select name="enabled"><option value="0">Desativado</option><option value="1"${profile?.enabled?' selected':''}>Habilitado</option></select></label>`+button('Salvar configuração'));
  const delegation=profile?.enabled&&agencyConfigured()?res.locals.form(url(ws,'/catalogo/'+id+'/tarefas'),
   `<input type="hidden" name="taskId" value="${randomUUID()}">`+area('prompt','Tarefa interna')+button('Delegar tarefa')):'';
  page(res,agent.name,`${link(url(ws),'Voltar à biblioteca')}<p>${esc(data.departmentName)} · ${esc(data.specialty)}</p>
   <p>${esc(data.description)}</p><p>${link(data.repository+'/blob/'+agent.revision+'/'+data.path,'Definição original no GitHub')} · MIT</p>
   <details><summary>Instruções originais</summary><pre class="admin-message">${esc(data.markdown)}</pre></details>
   <p>Modelo GPT-OSS 20B via Groq. Ferramentas externas indisponíveis para este agente.</p>${settings}${delegation}`);
 });
 app.post(path+'/catalogo/:id',(req,res)=>{
  const ws=req.crmWorkspace.id,id=req.params.id;
  const instructions=plain(req.body.instructions,2000);
  if(instructions===null||!['0','1'].includes(req.body.enabled))return res.sendStatus(422);
  if(!catalog(id,revision))return res.sendStatus(404);
  const enabled=Number(req.body.enabled);
  tx(()=>{
   run(`INSERT INTO agency_workspace_agents VALUES (?,?,?,?,?)
    ON CONFLICT (workspace_id,agent_id) DO UPDATE SET enabled=excluded.enabled,instructions=excluded.instructions`,ws,id,revision,enabled,instructions);
   if(!enabled)run(`UPDATE agency_tasks SET status='cancelled',updated_at=?
    WHERE workspace_id=? AND agent_id=? AND status IN ('queued','running')`,Date.now(),ws,id);
  });
  res.locals.go(url(ws,'/catalogo/'+id),'Configuração salva.');
 });
 app.post(path+'/catalogo/:id/tarefas',(req,res)=>{
  const ws=req.crmWorkspace.id,id=req.params.id,{taskId}=req.body,prompt=plain(req.body.prompt,2000);
  if(!uuid(taskId)||!prompt)return res.sendStatus(422);
  const status=enqueueAgencyTask(ws,taskId,id,req.user.email,prompt);
  if(status==='queued'||status==='duplicate')return res.locals.go(url(ws,'/tarefas/'+taskId),'Tarefa registrada.');
  if(status==='forbidden')return res.sendStatus(403);
  res.status(status==='quota'?429:409).send(status==='quota'?'Limite de 10 tarefas por workspace nas últimas 24 horas.':'Agente ou provedor indisponível.');
 });
 app.get(path+'/tarefas/:id/status',(req,res)=>{
  const task=get(`SELECT t.status,t.started_at,c.name FROM agency_tasks t JOIN agency_catalog c
   ON c.id=t.agent_id AND c.revision=t.revision WHERE t.workspace_id=? AND t.id=?`,req.crmWorkspace.id,req.params.id);
  if(!task)return res.sendStatus(404);
  res.json({pending:taskPending(task.status),status:taskStatus(task.status),state:task.status,progress:taskProgress(task.status),
   processing:task.name+' · Iniciada',startedAt:taskDateTime(task.started_at,req.crmWorkspace.timezone)});
 });
 app.get(path+'/tarefas/:id/resultado.md',(req,res)=>{
  const task=get('SELECT result FROM agency_tasks WHERE workspace_id=? AND id=?',req.crmWorkspace.id,req.params.id);
  if(!task?.result)return res.sendStatus(404);
  res.attachment('resultado-da-tarefa.md').type('text/plain').send(task.result);
 });
 app.get(path+'/tarefas/:id',(req,res)=>{
  const workspace=req.crmWorkspace, id=req.params.id;
  const requested=typeof req.query.aba==='string'&&Object.hasOwn(taskTabs,req.query.aba)?req.query.aba:'';
  const task=get(`SELECT t.id,t.agent_id,t.status,t.prompt,t.actor,t.created_at,t.started_at,t.updated_at,t.reviewed_by,
   t.attempts,t.model,t.input_tokens,t.output_tokens,t.result IS NOT NULL AS has_result,
   CASE WHEN ? IN ('','resultados') THEN t.result END AS result,
   CASE WHEN ?='geral' OR (?='' AND t.result IS NULL) THEN t.instructions END AS instructions,c.name,
   json_extract(c.data,'$.avatar') AS avatar,json_extract(c.data,'$.departmentName') AS department,
   json_extract(c.data,'$.specialty') AS specialty
   FROM agency_tasks t JOIN agency_catalog c ON c.id=t.agent_id AND c.revision=t.revision
   WHERE t.workspace_id=? AND t.id=?`,requested,requested,requested,workspace.id,id);
  if(!task)return res.sendStatus(404);
  const path='/tarefas/'+id;
  renderAgencyTask(res,{task,workspace,tab:requested||(task.has_result?'resultados':'geral'),urls:{
   library:url(workspace.id),task:url(workspace.id,path),status:url(workspace.id,path+'/status'),
   download:url(workspace.id,path+'/resultado.md'),agent:url(workspace.id,'/catalogo/'+task.agent_id),
   tab:tab=>url(workspace.id,path,{aba:tab})
  }});
 });
 app.post(path+'/tarefas/:id',(req,res)=>{
  const ws=req.crmWorkspace.id,id=req.params.id;
  if(req.body.status!=='cancelled')return res.sendStatus(422);
  if(!run(`UPDATE agency_tasks SET status='cancelled',reviewed_by=?,updated_at=?
   WHERE workspace_id=? AND id=? AND status IN ('queued','running')`,req.user.email,Date.now(),ws,id).changes)return res.sendStatus(409);
  res.locals.go(url(ws,'/tarefas/'+id),'Tarefa cancelada.');
 });
 app.post(path+'/pausar',(req,res)=>{
  const ws=req.crmWorkspace.id;
  tx(()=>{
   run('UPDATE agency_workspace_agents SET enabled=0 WHERE workspace_id=?',ws);
   run("UPDATE agency_tasks SET status='cancelled',updated_at=? WHERE workspace_id=? AND status IN ('queued','running')",Date.now(),ws);
  });
  res.locals.go(url(ws),'Agentes pausados.');
 });
}
