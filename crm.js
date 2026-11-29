import {all,get,run,tx} from './db.js';
import {companyDetails,crmActions} from './crm-company.js';
import {companyStatus,esc} from './view.js';

import {defaultWorkspace,linkLead,salesPipeline} from './crm-lead-data.js';
import {kanbanRoutes} from './crm-kanban.js';
import {sdrRoutes} from './crm-sdr-routes.js';
const crmPath='/admin/crm';
const workspaceUrl=(id,company)=>crmPath+'?'+new URLSearchParams(company?{workspace:id,empresa:company}:{workspace:id});
const stages=[
 ['qualification','Qualificação','open'],['discovery','Diagnóstico','open'],
 ['proposal','Proposta','open'],['negotiation','Negociação','open'],
 ['won','Ganha','won'],['lost','Perdida','lost']
];

export function linkCrmCompany(project){
 run(`INSERT INTO crm_companies (workspace_id,id,project_id,name)
  SELECT w.id,p.id,p.id,p.name FROM projects p JOIN crm_workspaces w ON w.id=?
  WHERE (? IS NULL OR p.id=?) AND NOT EXISTS (SELECT 1 FROM crm_companies c WHERE c.project_id=p.id)
  ON CONFLICT(workspace_id,id) DO NOTHING`,defaultWorkspace,project,project);
}

export function initializeCrm(adminEmail){
 tx(()=>{
  run('INSERT INTO crm_workspaces (id,name) VALUES (?,?) ON CONFLICT(id) DO NOTHING',defaultWorkspace,'AM Consultoria');
  if(adminEmail)run(`INSERT INTO crm_memberships (workspace_id,user_email,role)
   SELECT ?,email,'owner' FROM users WHERE email=? AND project IS NULL
   AND NOT EXISTS (SELECT 1 FROM crm_memberships WHERE workspace_id=? AND role='owner')
   ON CONFLICT(workspace_id,user_email) DO NOTHING`,defaultWorkspace,adminEmail,defaultWorkspace);
  const pipeline=run(`INSERT INTO crm_pipelines (workspace_id,id,name) VALUES (?,'sales','Vendas')
   ON CONFLICT(workspace_id,id) DO NOTHING`,defaultWorkspace);
  if(pipeline.changes){
   stages.forEach(([id,name,kind],position)=>run(`INSERT INTO crm_pipeline_stages
    (workspace_id,pipeline_id,id,name,position,kind) VALUES (?,'sales',?,?,?,?)`,defaultWorkspace,id,name,position,kind));
  }
  run(`INSERT INTO crm_pipeline_lead_limits (workspace_id,pipeline_id,first_hours,proposal_hours,idle_hours,proposal_stage)
   SELECT ?,?,24,72,168,id FROM crm_pipeline_stages WHERE workspace_id=? AND pipeline_id=? AND id='proposal'
   ON CONFLICT(workspace_id,pipeline_id) DO NOTHING`,defaultWorkspace,salesPipeline,defaultWorkspace,salesPipeline);
  linkLead();
  linkCrmCompany(null);
 });
}

export function crmRoutes(app){
 app.use(crmPath,(req,res,next)=>{
  const memberships=all(`SELECT w.id,w.name,w.timezone,m.role,m.user_email AS email FROM crm_memberships m JOIN crm_workspaces w ON w.id=m.workspace_id
   WHERE m.user_email=? AND m.active=1 AND w.active=1 ORDER BY w.name,w.id`,req.user.email);
  if(!memberships.length)return res.sendStatus(403);
  const workspace=req.query.workspace===undefined?memberships.find(w=>w.id===defaultWorkspace)||memberships[0]:
   memberships.find(w=>w.id===req.query.workspace);
  if(!workspace)return res.sendStatus(404);
  req.crmWorkspace=workspace;
  req.crmMemberships=memberships;
  next();
 });
 kanbanRoutes(app);
 sdrRoutes(app);
 crmActions(app,crmPath,workspaceUrl);
 app.get(crmPath,(req,res)=>{
  const workspace=req.crmWorkspace;
  const memberships=req.crmMemberships;
  if(req.query.empresa!==undefined){
   if(typeof req.query.empresa!=='string')return res.sendStatus(404);
   const company=get(`SELECT c.id,c.project_id,c.owner_email,COALESCE(p.name,c.name) AS name,
    (c.archived_at IS NOT NULL OR COALESCE(p.paused,0)<>0) AS inactive
    FROM crm_companies c LEFT JOIN projects p ON p.id=c.project_id
    WHERE c.workspace_id=? AND c.id=?`,workspace.id,req.query.empresa);
   if(!company)return res.sendStatus(404);
   return companyDetails(req,res,company,crmPath,workspaceUrl);
  }
  const companies=all(`SELECT c.id,c.project_id,COALESCE(p.name,c.name) AS name,(c.archived_at IS NOT NULL OR COALESCE(p.paused,0)<>0) AS inactive
   FROM crm_companies c LEFT JOIN projects p ON p.id=c.project_id
   WHERE c.workspace_id=? ORDER BY name COLLATE NOCASE,c.id`,workspace.id);
  const pipelines=all(`SELECT p.id,p.name,s.name AS stage FROM crm_pipelines p LEFT JOIN crm_pipeline_stages s
   ON s.workspace_id=p.workspace_id AND s.pipeline_id=p.id AND s.archived_at IS NULL
   WHERE p.workspace_id=? AND p.archived_at IS NULL ORDER BY p.name,p.id,s.position`,workspace.id);
  const grouped=new Map();
  for(const {id,name,stage} of pipelines){
   if(!grouped.has(id))grouped.set(id,{name,stages:[]});
   if(stage)grouped.get(id).stages.push(stage);
  }
  const workspaceNav=memberships.length>1?`<nav class="admin-tabs" aria-label="Workspaces do CRM">${memberships.map(w=>
   `<a href="${esc(workspaceUrl(w.id))}"${w.id===workspace.id?' aria-current="page"':''}>${esc(w.name)}</a>`).join('')}</nav>`:'';
  const companyRows=companies.map(company=>{
   const name=`<a class="admin-action" href="${esc(workspaceUrl(workspace.id,company.id))}">${esc(company.name)}</a>`;
   return `<tr><td>${name}</td><td>${companyStatus(company.inactive)}</td></tr>`;
  }).join('');
  const pipelineList=[...grouped.values()].map(pipeline=>
   `<li><div><strong>${esc(pipeline.name)}</strong>${pipeline.stages.length?`<p>${pipeline.stages.map(esc).join(' · ')}</p>`:''}</div></li>`).join('');
  res.locals.page('CRM',`<link rel="stylesheet" href="/crm-sdr.css?v=2"><section class="admin-content"><div class="wrap">
   <div class="admin-heading"><div><h1>CRM</h1><p class="admin-meta">${esc(workspace.name)}</p></div><div class="client-actions"><a class="button" href="/admin/crm/kanban?workspace=${encodeURIComponent(workspace.id)}">Abrir Kanban comercial</a>
   <a class="button" href="/admin/crm/sdr?workspace=${encodeURIComponent(workspace.id)}">Caixa de entrada SDR</a></div></div>
   ${workspaceNav}
   <section aria-labelledby="crm-companies"><h2 id="crm-companies">Empresas</h2>
    ${companyRows?`<div class="panel admin-table crm-company-table" role="region" aria-labelledby="crm-companies" tabindex="0"><table>
     <thead><tr><th scope="col">Empresa</th><th scope="col">Situação</th></tr></thead><tbody>${companyRows}</tbody></table></div>`:
     '<p class="muted">Nenhuma empresa neste workspace.</p>'}
   </section>
   <section class="panel admin-panel" aria-labelledby="crm-pipelines"><h2 id="crm-pipelines">Pipelines</h2>
    ${pipelineList?`<ul class="admin-list">${pipelineList}</ul>`:'<p class="muted">Nenhum pipeline neste workspace.</p>'}
   </section>
  </div></section>`);
 });
}
