import {randomUUID} from 'node:crypto';
import {all,get,run,tx} from './db.js';
import {defaultWorkspace} from './crm-lead-data.js';
import {dateOK,localDate} from './method.js';
import {button,esc,input} from './view.js';

const manager=role=>['owner','admin'].includes(role);
const canEdit=(role,owner,email)=>manager(role)||(role==='sales'&&owner===email);
const text=(raw,max=300)=>typeof raw==='string'&&raw.trim().length<=max?raw.trim():'';
const optional=(raw,max)=>raw===undefined||raw===''||Boolean(text(raw,max));
const formatValue=(cents,currency)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency}).format(cents/100);
const contactEmail=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const money=raw=>{
 const value=text(raw,15);
 if(!/^[0-9]{1,10}(?:[.,][0-9]{1,2})?$/.test(value))return null;
 const [whole,fraction='']=value.split(/[.,]/);
 return Number(whole)*100+Number(fraction.padEnd(2,'0'));
};
const option=(id,label)=>`<option value="${esc(id)}">${esc(label)}</option>`;
const action=(path,company,suffix,workspace)=>path+'/'+encodeURIComponent(company)+'/'+suffix+'?'+new URLSearchParams({workspace});
const stages=(workspace,pipeline)=>all(`SELECT s.id,s.name,s.kind FROM crm_pipeline_stages s JOIN crm_pipelines p
 ON p.workspace_id=s.workspace_id AND p.id=s.pipeline_id
 WHERE s.workspace_id=? AND s.pipeline_id=? AND s.archived_at IS NULL AND p.archived_at IS NULL
 ORDER BY s.position`,workspace,pipeline);

export function crmActions(app,path,workspaceUrl){
 function register(suffix,apply){
  app.post(path+'/:company/'+suffix,(req,res)=>{
   const workspace=req.crmWorkspace.id;
   const actor=req.user.email;
   const companyId=req.params.company;
   const outcome=tx(()=>{
    const membership=get(`SELECT m.role FROM crm_memberships m JOIN crm_workspaces w ON w.id=m.workspace_id
     WHERE m.workspace_id=? AND m.user_email=? AND m.active=1 AND w.active=1`,workspace,actor);
    if(!membership||membership.role==='reader')return 403;
    const company=get(`SELECT c.id,c.owner_email,(c.archived_at IS NOT NULL OR COALESCE(p.paused,0)<>0) AS inactive
     FROM crm_companies c LEFT JOIN projects p ON p.id=c.project_id WHERE c.workspace_id=? AND c.id=?`,workspace,companyId);
    if(!company)return 404;
    if(company.inactive)return 'Esta empresa está inativa.';
    return apply({workspace,actor,role:membership.role,company,body:req.body});
   });
   if(typeof outcome==='number')return res.sendStatus(outcome);
   return res.locals.go(workspaceUrl(workspace,companyId),outcome);
  });
 }

 register('contatos',({workspace,actor,role,company,body})=>{
  if(!canEdit(role,company.owner_email,actor))return 403;
  const name=text(body.name);
  const email=text(body.email,254).toLowerCase();
  const phone=text(body.phone,40);
  const jobTitle=text(body.jobTitle,120);
  if(!name||!optional(body.email,254)||email&&!contactEmail.test(email)||!optional(body.phone,40)||!optional(body.jobTitle,120)){
   return 'Confira o nome, o e-mail, o telefone e o cargo do contato.';
  }
  const id=randomUUID();
  run('INSERT INTO crm_contacts (workspace_id,id,name,email,phone) VALUES (?,?,?,?,?)',workspace,id,name,email||null,phone||null);
  run('INSERT INTO crm_company_contacts (workspace_id,company_id,contact_id,job_title) VALUES (?,?,?,?)',
   workspace,company.id,id,jobTitle||null);
  return 'Contato cadastrado.';
 });

 register('oportunidades',({workspace,actor,role,company,body})=>{
  if(!canEdit(role,company.owner_email,actor))return 403;
  const title=text(body.title);
  const pipeline=text(body.pipeline);
  const contact=text(body.contact);
  const due=text(body.due,10);
  const amount=money(body.amount);
  if(!title||!pipeline||!optional(body.contact,300)||!optional(body.due,10)||due&&!dateOK(due)||
     (body.amount!==undefined&&body.amount!==''&&amount===null))return 'Confira o título, o pipeline, o valor e a previsão de fechamento.';
  const first=stages(workspace,pipeline).find(stage=>stage.kind==='open');
  if(!first)return 'Escolha um pipeline ativo com uma etapa aberta.';
  if(contact&&!get(`SELECT 1 FROM crm_company_contacts l JOIN crm_contacts c ON c.workspace_id=l.workspace_id AND c.id=l.contact_id
   WHERE l.workspace_id=? AND l.company_id=? AND l.contact_id=? AND l.ended_at IS NULL AND c.archived_at IS NULL`,
   workspace,company.id,contact))return 'Escolha um contato ativo desta empresa.';
  const id=randomUUID();
  run(`INSERT INTO crm_opportunities (workspace_id,id,company_id,pipeline_id,stage_id,owner_email,title,estimated_cents,expected_close_on)
   VALUES (?,?,?,?,?,?,?,?,?)`,workspace,id,company.id,pipeline,first.id,actor,title,amount,due||null);
  if(contact)run('INSERT INTO crm_opportunity_contacts (workspace_id,company_id,opportunity_id,contact_id) VALUES (?,?,?,?)',
   workspace,company.id,id,contact);
  return 'Oportunidade cadastrada.';
 });

 register('etapa',({workspace,actor,role,company,body})=>{
  const opportunity=get(`SELECT o.*,s.name AS stage_name,s.kind AS stage_kind FROM crm_opportunities o JOIN crm_pipeline_stages s
   ON s.workspace_id=o.workspace_id AND s.pipeline_id=o.pipeline_id AND s.id=o.stage_id
   WHERE o.workspace_id=? AND o.company_id=? AND o.id=? AND o.archived_at IS NULL`,workspace,company.id,text(body.opportunity));
  if(!opportunity)return 404;
  if(!canEdit(role,opportunity.owner_email,actor))return 403;
  const stage=stages(workspace,opportunity.pipeline_id).find(s=>s.id===text(body.stage));
  if(!stage)return 'Selecione uma etapa ativa do pipeline.';
  if(stage.id===opportunity.stage_id)return 'A oportunidade já está nessa etapa.';
  if(opportunity.stage_kind!=='open'&&(!manager(role)||stage.kind!=='open'))return 403;
  const amount=stage.kind==='won'?money(body.finalAmount):null;
  const reason=stage.kind==='lost'?text(body.reason,1000):'';
  const closedOn=stage.kind==='open'?'':text(body.closedOn,10);
  if((stage.kind==='won'&&amount===null)||(stage.kind==='lost'&&!reason)||(stage.kind!=='open'&&!dateOK(closedOn))){
   return 'Informe a data de fechamento e o valor final para uma venda ganha, ou o motivo para uma venda perdida.';
  }
  run(`UPDATE crm_opportunities SET stage_id=?,final_cents=?,loss_reason=?,closed_at=?
   WHERE workspace_id=? AND company_id=? AND id=?`,stage.id,amount,reason||null,closedOn||null,workspace,company.id,opportunity.id);
  run(`INSERT INTO crm_activities (workspace_id,id,company_id,opportunity_id,author_email,kind,body)
   VALUES (?,?,?,?,?,'stage_changed',?)`,workspace,randomUUID(),company.id,opportunity.id,actor,
   JSON.stringify({from:opportunity.stage_name,to:stage.name}));
  return 'Etapa atualizada e registrada no histórico.';
 });
}

export function companyDetails(req,res,company,path,workspaceUrl){
 const {id:workspace,role,name:workspaceName}=req.crmWorkspace;
 const actor=req.user.email;
 const contacts=all(`SELECT c.id,c.name,c.email,c.phone,l.job_title FROM crm_company_contacts l JOIN crm_contacts c
  ON c.workspace_id=l.workspace_id AND c.id=l.contact_id
  WHERE l.workspace_id=? AND l.company_id=? AND l.ended_at IS NULL AND c.archived_at IS NULL
  ORDER BY c.name COLLATE NOCASE,c.id`,workspace,company.id);
 const opportunities=all(`SELECT o.*,p.name AS pipeline_name,s.name AS stage_name,s.kind AS stage_kind,
  (SELECT group_concat(c.name,', ') FROM crm_opportunity_contacts l JOIN crm_contacts c
   ON c.workspace_id=l.workspace_id AND c.id=l.contact_id
   WHERE l.workspace_id=o.workspace_id AND l.opportunity_id=o.id) AS contacts
  FROM crm_opportunities o JOIN crm_pipelines p ON p.workspace_id=o.workspace_id AND p.id=o.pipeline_id
  JOIN crm_pipeline_stages s ON s.workspace_id=o.workspace_id AND s.pipeline_id=o.pipeline_id AND s.id=o.stage_id
  WHERE o.workspace_id=? AND o.company_id=? AND o.archived_at IS NULL ORDER BY o.title COLLATE NOCASE,o.id`,workspace,company.id);
 const activeStages=new Map();
 const pipelineRows=all(`SELECT p.id AS pipeline_id,p.name AS pipeline_name,s.id,s.name,s.kind
  FROM crm_pipelines p JOIN crm_pipeline_stages s ON s.workspace_id=p.workspace_id AND s.pipeline_id=p.id
  WHERE p.workspace_id=? AND p.archived_at IS NULL AND s.archived_at IS NULL
  ORDER BY p.name,p.id,s.position`,workspace);
 for(const {pipeline_id,pipeline_name,id,name,kind} of pipelineRows){
  if(!activeStages.has(pipeline_id))activeStages.set(pipeline_id,{id:pipeline_id,name:pipeline_name,stages:[]});
  activeStages.get(pipeline_id).stages.push({id,name,kind});
 }
 const availablePipelines=[...activeStages.values()].filter(p=>p.stages.some(s=>s.kind==='open'));
 const history=all(`SELECT a.occurred_at,a.body,o.title FROM crm_activities a JOIN crm_opportunities o
  ON o.workspace_id=a.workspace_id AND o.company_id=a.company_id AND o.id=a.opportunity_id
  WHERE a.workspace_id=? AND a.company_id=? AND a.kind='stage_changed' ORDER BY a.occurred_at DESC,a.rowid DESC LIMIT 30`,workspace,company.id);
 const allowCreation=!company.inactive&&canEdit(role,company.owner_email,actor);
 const form=(suffix,body)=>res.locals.form(action(path,company.id,suffix,workspace),body,'company-profile-form');
 const amountField=(name,label)=>`<label>${label}<input name="${name}" inputmode="decimal" maxlength="13" placeholder="0,00"></label>`;
 const contactForm=allowCreation?`<details><summary>Novo contato</summary>${form('contatos',
  input('name','Nome')+input('jobTitle','Cargo','','text',false)+input('email','E-mail','','email',false)+
  input('phone','Telefone','','tel',false)+button('Cadastrar contato'))}</details>`:'';
 const opportunityForm=allowCreation&&availablePipelines.length?`<details><summary>Nova oportunidade</summary>${form('oportunidades',
  input('title','Título')+
  `<label>Pipeline<select name="pipeline">${availablePipelines.map(p=>option(p.id,p.name)).join('')}</select></label>`+
  `<label>Contato<select name="contact">${option('','Sem contato')}${contacts.map(c=>option(c.id,c.name)).join('')}</select></label>`+
  amountField('amount','Valor estimado em reais')+input('due','Previsão de fechamento','','date',false)+
  button('Cadastrar oportunidade'))}</details>`:'';
 const opportunityRows=opportunities.map(o=>{
  const transitions=!company.inactive&&canEdit(role,o.owner_email,actor)?(activeStages.get(o.pipeline_id)?.stages||[])
   .filter(s=>s.id!==o.stage_id&&(o.stage_kind==='open'||(manager(role)&&s.kind==='open'))):[];
  const move=transitions.length?`<details><summary>Alterar etapa</summary>${form('etapa',
   `<input type="hidden" name="opportunity" value="${esc(o.id)}">
   <label>Nova etapa<select name="stage" required>${option('','Selecione')}${transitions.map(s=>option(s.id,s.name)).join('')}</select></label>`+
   (transitions.some(s=>s.kind!=='open')?input('closedOn','Data de fechamento','','date',false)+
    amountField('finalAmount',`Valor final em ${o.currency} (ganha)`)+input('reason','Motivo da perda','','text',false):'')+
   button('Salvar etapa'))}</details>`:'';
  const value=o.final_cents??o.estimated_cents;
  const date=o.closed_at||o.expected_close_on;
  return `<li><div><strong>${esc(o.title)}</strong><p>${esc(o.pipeline_name)} · ${esc(o.stage_name)}${value!==null?' · '+esc(formatValue(value,o.currency)):''}</p>
   ${dateOK(date)?`<p>${o.closed_at?'Fechada em':'Previsão para'} ${esc(localDate(date))}</p>`:''}
   ${o.contacts?`<p>${esc(o.contacts)}</p>`:''}${o.loss_reason?`<p>Motivo da perda · ${esc(o.loss_reason)}</p>`:''}${move}</div></li>`;
 }).join('');
 const contactRows=contacts.map(c=>`<li><div><strong>${esc(c.name)}</strong>
  ${[c.job_title,c.email,c.phone].filter(Boolean).map(value=>`<p>${esc(value)}</p>`).join('')}</div></li>`).join('');
 const activityRows=history.map(item=>{
  const {from,to}=JSON.parse(item.body);
  return `<li><div><strong>${esc(item.title)}</strong><p>${esc(from)} → ${esc(to)}</p>
   <time datetime="${esc(item.occurred_at.replace(' ','T')+'Z')}">${esc(localDate(item.occurred_at.slice(0,10)))}</time></div></li>`;
 }).join('');
 const list=(rows,empty)=>rows?`<ul class="admin-list">${rows}</ul>`:`<p class="muted">${empty}</p>`;
 const portfolio=company.project_id?`<a class="admin-action" href="/admin/projetos/${encodeURIComponent(company.project_id)}">Abrir ficha da empresa</a>`:'';
 const intelligence=workspace===defaultWorkspace&&!req.user.crmScoped&&company.id?
  `<a class="admin-action" href="/admin/empresas/inteligencia/${encodeURIComponent(company.id)}">Inteligência empresarial</a>`:'';
 res.locals.page(company.name,`<section class="admin-content"><div class="wrap">
  <a class="admin-action" href="${esc(workspaceUrl(workspace))}">Voltar ao CRM</a>
  <div class="admin-heading"><div><h1>${esc(company.name)}</h1><p class="admin-meta">${esc(workspaceName)}</p></div><div class="client-actions">${portfolio}${intelligence}</div></div>
  <div class="admin-split">
   <section class="panel admin-panel" aria-labelledby="crm-contacts"><h2 id="crm-contacts">Contatos</h2>
    ${list(contactRows,'Nenhum contato cadastrado nesta empresa.')}${contactForm}</section>
   <section class="panel admin-panel" aria-labelledby="crm-opportunities"><h2 id="crm-opportunities">Oportunidades</h2>
    ${list(opportunityRows,'Nenhuma oportunidade nesta empresa.')}${opportunityForm}</section>
  </div>
  <section class="panel admin-panel" aria-labelledby="crm-history"><h2 id="crm-history">Histórico de etapas</h2>
   ${list(activityRows,'Nenhuma mudança de etapa registrada.')}</section>
 </div></section>`);
}
