import {agencyLocalizations,starStages} from './agency-localizations.js';
import {renderAgencyResult} from './agency-result-view.js';
import {randomUUID} from 'node:crypto';
import {all,get,run,tx} from './db.js';
import {agencyConfigured,enqueueAgencyTask} from './agency-engine.js';
import {manager} from './crm-lead-data.js';
import {area,button,esc} from './view.js';

export const agencyPath='/admin/agentes';
const path=agencyPath;
const activeTask=status=>status==='queued'||status==='running';
const labels={queued:'Na fila',running:'Trabalhando',review:'Concluído',done:'Concluído',rejected:'Reprovado',error:'Erro',cancelled:'Cancelado'};
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const url=(workspace,suffix='',params={})=>path+suffix+'?'+new URLSearchParams({workspace,...params});
const link=(href,label)=>`<a class="admin-action" href="${esc(href)}">${esc(label)}</a>`;
const page=(res,title,html)=>res.locals.page(title,`<section class="admin-content"><div class="wrap agency-center"><h1>${esc(title)}</h1>${html}</div></section>`,{agencyStyles:true});
const taskTitle=(task)=>agencyLocalizations[task.agent_id]?.[0]??task.name;
const starLabel=stage=>starStages[stage]||'—';
const activityDate=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeZone:'America/Sao_Paulo'});
const agentIcon='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2"/></svg>';
const options=(entries,current)=>entries.map(([key,name])=>`<option value="${esc(key)}"${current===key?' selected':''}>${esc(name)}</option>`).join('');
const plain=(value,max)=>typeof value==='string'&&value.trim().length<=max?value.trim():null;
const catalog=(id,revision)=>get('SELECT * FROM agency_catalog WHERE id=? AND revision=?',id,revision);

export function agencyRoutes(app,revision){
 app.use(path,(req,res,next)=>manager(req.crmWorkspace.role)?next():res.sendStatus(403));
 app.get(path,(req,res)=>{
  const ws=req.crmWorkspace.id;
  const search=plain(req.query.q,120)||'';
  const dept=plain(req.query.departamento,40)||'';
  const stage=typeof req.query.etapa==='string'&&Object.hasOwn(starStages,req.query.etapa)?req.query.etapa:'';
  const status=['enabled','disabled'].includes(req.query.status)?req.query.status:'';
  const scope=req.query.escopo==='ativos'?'ativos':'biblioteca';
  const view=req.query.visao==='lista'?'lista':'cards';
  const pageNumber=Math.min(10000,Math.max(1,Number.parseInt(req.query.pagina,10)||1));
  const departments=all("SELECT DISTINCT department,json_extract(data,'$.departmentName') AS name FROM agency_catalog WHERE revision=? ORDER BY name",revision);
  const translations=Object.entries(agencyLocalizations);
  const entries=all(`WITH localized(id,name,stage,description) AS (VALUES ${translations.map(()=>'(?,?,?,?)').join(',')}),
   matches AS (
    SELECT c.id,COALESCE(l.name,c.name) AS name,l.stage,a.enabled,
     COALESCE(l.description,json_extract(c.data,'$.description')) AS description,
     json_extract(c.data,'$.specialty') AS specialty,json_extract(c.data,'$.departmentName') AS departmentName
    FROM agency_catalog c LEFT JOIN localized l ON l.id=c.id
    LEFT JOIN agency_workspace_agents a ON a.workspace_id=? AND a.agent_id=c.id
    WHERE c.revision=? AND (?='' OR c.department=?) AND (?='' OR l.stage=?)
     AND (?='biblioteca' OR a.enabled=1) AND (?='' OR COALESCE(a.enabled,0)=?)
     AND instr(lower(COALESCE(l.name,c.name)||' '||c.name||' '||json_extract(c.data,'$.specialty')),?)>0
    ORDER BY departmentName,name,c.id LIMIT 13 OFFSET ?
   )
   SELECT matches.*,(SELECT MAX(t.updated_at) FROM agency_tasks t
    WHERE t.workspace_id=? AND t.agent_id=matches.id) AS lastActivity
   FROM matches ORDER BY departmentName,name,id`,
   ...translations.flatMap(([id,values])=>[id,...values]),ws,revision,dept,dept,stage,stage,scope,status,status==='enabled'?1:0,
   search.toLowerCase(),(pageNumber-1)*12,ws);
  const counts=all("SELECT CASE WHEN status='review' THEN 'done' ELSE status END AS status,COUNT(*) AS n FROM agency_tasks WHERE workspace_id=? GROUP BY 1",ws);
  const tasks=all(`SELECT t.id,t.status,t.agent_id,c.name FROM agency_tasks t JOIN agency_catalog c
   ON c.id=t.agent_id AND c.revision=t.revision WHERE t.workspace_id=? ORDER BY t.created_at DESC,t.id LIMIT 12`,ws);
  const paging={q:search,departamento:dept,etapa:stage,status,escopo:scope,visao:view};
  const tab=(key,label)=>`<a href="${esc(url(ws,'',{...paging,status:'',escopo:key}))}"${scope===key?' aria-current="page"':''}>${label}</a>`;
  const filter=`<form method="get" action="${path}" class="agency-filters"><input type="hidden" name="workspace" value="${esc(ws)}">
   <label>Buscar especialista<input type="search" name="q" value="${esc(search)}" maxlength="120"></label>
   <label>Departamento<select name="departamento">${options([['','Todos'],...departments.map(d=>[d.department,d.name])],dept)}</select></label>
   <label>Etapa STAR<select name="etapa">${options([['','Todas'],...Object.entries(starStages)],stage)}</select></label>
   <input type="hidden" name="escopo" value="${scope}"><label>Status<select name="status">${options([['','Todos'],['enabled','Ativos'],['disabled','Inativos']],status)}</select></label>
   <label>Visualização<select name="visao">${options([['cards','Cartões'],['lista','Lista']],view)}</select></label>
   ${button('Filtrar')}</form>`;
  const cards=entries.slice(0,12).map(a=>`<article class="agency-card">
   <div class="agency-card-top"><span class="agency-icon">${agentIcon}</span><span class="agency-badge${a.enabled?' agency-active':''}">${a.enabled?'Ativo':'Inativo'}</span></div>
   <div><h2>${esc(a.name)}</h2><div class="agency-specialty">${esc(a.specialty)}</div></div>
   <div class="agency-meta">${esc(a.departmentName)}</div>
   <p class="agency-description">${esc(a.description)}</p>
   <div class="agency-card-footer">${a.stage?`<span class="agency-stage">${esc(starLabel(a.stage))}</span>`:''}${a.lastActivity?`<small>Última atividade ${activityDate.format(a.lastActivity)}</small>`:''}
   ${link(url(ws,'/catalogo/'+a.id),a.enabled&&agencyConfigured()?'Configurar ou delegar':'Configurar')}</div></article>`).join('');
  page(res,'Equipe digital STAR',`
   <p class="agency-intro">Especialistas em gestão e implantação empresarial</p>
   ${agencyConfigured()?'':'<p class="agency-provider">A execução de tarefas está indisponível. Solicite a configuração do provedor à administração.</p>'}
   <nav class="agency-tabs" aria-label="Especialistas">${tab('biblioteca','Biblioteca')}${tab('ativos','Ativos na empresa')}</nav>
   ${filter}<div class="agency-grid${view==='lista'?' agency-list':''}">${cards||'<p>Nenhum especialista encontrado.</p>'}</div>
   <nav class="agency-pagination" aria-label="Paginação">${pageNumber>1?link(url(ws,'',{...paging,pagina:pageNumber-1}),'Anterior'):''}
   ${entries.length>12?link(url(ws,'',{...paging,pagina:pageNumber+1}),'Próxima'):''}</nav>
   <section class="agency-panel"><h2>Tarefas da empresa</h2>
   <p>${counts.map(row=>esc(labels[row.status]+': '+row.n)).join(' · ')||'Nenhuma tarefa registrada.'}</p>
   <ul>${tasks.map(t=>`<li>${link(url(ws,'/tarefas/'+t.id),taskTitle(t))} · ${esc(labels[t.status])}</li>`).join('')}</ul>
   ${res.locals.form(url(ws,'/pausar'),button('Pausar todos os agentes'),'')}</section>`);
 });
 app.get(path+'/catalogo/:id',(req,res)=>{
  const ws=req.crmWorkspace.id,id=req.params.id;
  const profile=get('SELECT * FROM agency_workspace_agents WHERE workspace_id=? AND agent_id=?',ws,id);
  const agent=catalog(id,profile?.revision||revision);
  if(!agent)return res.sendStatus(404);
  const data=JSON.parse(agent.data);
  const [name,stage,description]=agencyLocalizations[id]??[agent.name,'',data.description];
  const settings=res.locals.form(url(ws,'/catalogo/'+id),area('instructions','Instruções da empresa',profile?.instructions||'',false)+
   `<label>Status<select name="enabled"><option value="0">Desativado</option><option value="1"${profile?.enabled?' selected':''}>Habilitado</option></select></label>`+button('Salvar configuração'));
  const delegation=profile?.enabled&&agencyConfigured()?res.locals.form(url(ws,'/catalogo/'+id+'/tarefas'),
   `<input type="hidden" name="taskId" value="${randomUUID()}">`+area('prompt','Tarefa interna')+button('Delegar tarefa')):'';
  page(res,name,`${link(url(ws),'Voltar à central')}<p>${esc(data.departmentName)} · ${esc(data.specialty)}${stage?' · '+esc(starLabel(stage)):''}</p>
   <p>${esc(description)}</p><p>${link(data.repository+'/blob/'+agent.revision+'/'+data.path,'Definição original no GitHub')} · MIT</p>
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
  const task=get('SELECT status FROM agency_tasks WHERE workspace_id=? AND id=?',req.crmWorkspace.id,req.params.id);
  if(!task)return res.sendStatus(404);
  res.json({pending:activeTask(task.status),status:labels[task.status]});
 });
 app.get(path+'/tarefas/:id',(req,res)=>{
  const ws=req.crmWorkspace.id;
  const t=get(`SELECT t.*,c.name FROM agency_tasks t JOIN agency_catalog c ON c.id=t.agent_id AND c.revision=t.revision
   WHERE t.workspace_id=? AND t.id=?`,ws,req.params.id);
  if(!t)return res.sendStatus(404);
  const pending=activeTask(t.status),taskPath='/tarefas/'+t.id;
  const statusAttributes=pending?` data-agency-status="${esc(url(ws,taskPath+'/status'))}"`:'';
  page(res,'Tarefa de '+taskTitle(t),`${link(url(ws),'Voltar à central')}<p role="status">Status: <span${statusAttributes}>${esc(labels[t.status])}</span></p>
   ${pending?`<script src="/agency-task-status.js?v=1" defer></script><p class="muted">O resultado aparece aqui quando a tarefa terminar. ${link(url(ws,taskPath),'Atualizar agora')}</p>`:''}
   <h2>Tarefa</h2><p class="admin-message">${esc(t.prompt)}</p>
   ${t.result?`<link rel="stylesheet" href="/agency-result.css?v=1"><section class="agency-result"><h2>Resultado</h2><div class="agency-result-body">${renderAgencyResult(t.result)}</div></section>`:''}
   ${t.model?`<p>Modelo: ${esc(t.model)} · Tokens de entrada: ${t.input_tokens??'—'} · Saída: ${t.output_tokens??'—'}</p>`:''}
   ${pending?res.locals.form(url(ws,taskPath),'<button class="button" name="status" value="cancelled">Cancelar tarefa</button>',''):''}`);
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
