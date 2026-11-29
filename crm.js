import {all,get,run,tx} from './db.js';

import {defaultWorkspace,linkLead,salesPipeline} from './crm-lead-data.js';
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

export function workspaceAccess(managersOnly=false){
 return (req,res,next)=>{
  const memberships=all(`SELECT w.id,w.name,w.timezone,m.role,m.user_email AS email FROM crm_memberships m JOIN crm_workspaces w ON w.id=m.workspace_id
   WHERE m.user_email=? AND m.active=1 AND w.active=1 AND (?=0 OR m.role IN ('owner','admin'))
   ORDER BY w.name,w.id`,req.user.email,managersOnly?1:0);
  if(!memberships.length)return res.sendStatus(403);
  const workspace=req.query.workspace===undefined?memberships.find(w=>w.id===defaultWorkspace)||memberships[0]:
   memberships.find(w=>w.id===req.query.workspace);
  if(!workspace)return res.sendStatus(404);
  req.crmWorkspace=workspace;
  req.crmMemberships=memberships;
  next();
 };
}

export async function crmRoutes(app){
 const [{kanbanRoutes},{sdrRoutes},{companyDetails,crmActions},{renderCrmDashboard}]=await Promise.all([
  import('./crm-kanban.js'),import('./crm-sdr-routes.js'),import('./crm-company.js'),import('./crm-dashboard.js')
 ]);
 app.use(crmPath,workspaceAccess());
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
  renderCrmDashboard(req,res,companies,memberships,workspaceUrl);
 });
}
