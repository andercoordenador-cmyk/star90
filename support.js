import {randomUUID} from 'node:crypto';
import {all,run} from './db.js';
import {esc,area,input,button,companyActivity} from './view.js';

const statuses={pending:'Novo',handling:'Em atendimento',done:'Concluído'};
const text=value=>typeof value==='string'?value.trim():'';

export function supportInbox(){
 return all('SELECT s.*,p.name FROM support_requests s JOIN projects p ON p.id=s.project').map(row=>({
  id:'suporte:'+row.id,created:row.created,status:row.status,support:true,
  data:{company:row.name,email:row.email,subject:row.subject,challenge:row.description}
 }));
}

export function updateSupportRequest(id,status){
 const previous=status==='handling'?'pending':'handling';
 return run('UPDATE support_requests SET status=? WHERE id=? AND status=?',status,id,previous).changes;
}

export function supportRoutes(router){
 router.get('/suporte',(req,res)=>{
  const rows=all('SELECT subject,description,status,created FROM support_requests WHERE project=? ORDER BY created DESC,id DESC',req.project.id);
  const submission=req.clientPreview?'':res.locals.form(req.root+'/suporte',
   '<h2>Nova solicitação</h2>'+input('subject','Assunto')+area('description','Descrição')+button('Enviar solicitação'),'panel support-form');
  const history=rows.map(row=>`<article class="panel">
   <div class="document-heading"><h3>${esc(row.subject)}</h3><span class="admin-badge${row.status==='done'?' company-active':''}">${statuses[row.status]}</span></div>
   <p class="admin-meta">${companyActivity(row.created)}</p><p class="document-note">${esc(row.description)}</p></article>`).join('');
  res.locals.page('Suporte',`<section class="admin-content"><div class="wrap"><h1>Suporte</h1>
   ${submission}<h2>Minhas solicitações</h2>${history||'<p class="muted">Nenhuma solicitação enviada.</p>'}</div></section>`);
 });
 router.post('/suporte',(req,res)=>{
  const url=req.root+'/suporte';
  const subject=text(req.body?.subject),description=text(req.body?.description);
  if(!subject||subject.length>300||!description||description.length>2000)
   return res.locals.go(url,'Preencha o assunto e a descrição da solicitação.');
  run('INSERT INTO support_requests(id,project,email,subject,description) VALUES(?,?,?,?,?)',
   randomUUID(),req.project.id,req.user.email,subject,description);
  res.locals.go(url,'Solicitação enviada.');
 });
}
