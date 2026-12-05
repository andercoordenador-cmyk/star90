import {randomUUID} from 'node:crypto';
import {all,run,tx} from './db.js';
import {esc,area,input,button,companyActivity} from './view.js';
import {itflowEnabledFor,queueITFlowSupport} from './itflow-support.js';

const statuses={pending:'Novo',handling:'Em atendimento',done:'Concluído'};
const text=value=>typeof value==='string'?value.trim():'';
const requestId=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function supportInbox(){
 return all(`SELECT s.*,p.name,i.state AS itflow_state,i.reference AS itflow_reference,i.check_failed
  FROM support_requests s JOIN projects p ON p.id=s.project LEFT JOIN support_itflow i ON i.request_id=s.id`).map(row=>({
  id:'suporte:'+row.id,created:row.created,status:row.status,support:true,
  itflowState:row.itflow_state,itflowReference:row.itflow_reference,itflowCheckFailed:row.check_failed,
  data:{company:row.name,email:row.email,subject:row.subject,challenge:row.description}
 }));
}

export function updateSupportRequest(id,status){
 const previous=status==='handling'?'pending':'handling';
 return run(`UPDATE support_requests SET status=? WHERE id=? AND status=?
  AND NOT EXISTS (SELECT 1 FROM support_itflow WHERE request_id=support_requests.id AND state IN ('queued','creating','linked'))`,
  status,id,previous).changes;
}

export function supportRoutes(router){
 router.get('/suporte',(req,res)=>{
  const rows=all(`SELECT s.id,s.subject,s.description,s.status,s.created,i.reference,i.check_failed
   FROM support_requests s LEFT JOIN support_itflow i ON i.request_id=s.id
   WHERE s.project=? ORDER BY s.created DESC,s.id DESC`,req.project.id);
  const forwards=itflowEnabledFor(req.project.id);
  const submission=req.clientPreview?'':res.locals.form(req.root+'/suporte',
   '<h2>Abrir chamado</h2><input type="hidden" name="supportId" value="'+randomUUID()+'">'+
    input('subject','Assunto')+area('description','Descrição')+
    (forwards?'<p class="admin-meta">O assunto e a descrição são encaminhados à equipe da AM pelo ITFlow.</p>':'')+
    button('Enviar solicitação'),'panel support-form');
  const history=rows.map(row=>`<article class="panel">
   <div class="document-heading"><h3>${esc(row.subject)}</h3><span class="admin-badge${row.status==='done'?' company-active':''}">${statuses[row.status]}</span></div>
   <p class="admin-meta">${companyActivity(row.created)} · Protocolo ${esc(row.reference||'STAR90-'+row.id.slice(0,8).toUpperCase())}</p>
   ${row.check_failed?'<p class="admin-meta">Exibindo a última situação confirmada.</p>':''}
   <p class="document-note">${esc(row.description)}</p></article>`).join('');
  res.locals.page('Suporte',`<section class="admin-content"><div class="wrap"><h1>Suporte</h1>
   <div class="${submission?'admin-split':''}">${submission}<div><h2>Meus chamados</h2>
   ${history||'<p class="muted">Nenhuma solicitação enviada.</p>'}</div></div></div></section>`);
 });
 router.post('/suporte',(req,res)=>{
  const url=req.root+'/suporte';
  const subject=text(req.body?.subject),description=text(req.body?.description);
  if(!subject||subject.length>300||!description||description.length>2000)
   return res.locals.go(url,'Preencha o assunto e a descrição da solicitação.');
  const id=req.body.supportId===undefined?randomUUID():text(req.body.supportId);
  if(!requestId.test(id))return res.locals.go(url,'Abra novamente o formulário para enviar a solicitação.');
  tx(()=>{
   if(run('INSERT INTO support_requests(id,project,email,subject,description) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING',
    id,req.project.id,req.user.email,subject,description).changes)queueITFlowSupport(id,req.project.id);
  });
  res.locals.go(url,'Solicitação enviada.');
 });
}
