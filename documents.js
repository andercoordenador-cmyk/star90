import {randomUUID} from 'node:crypto';
import {extname} from 'node:path';
import express from 'express';
import {all,get,run,tx} from './db.js';
import {same} from './auth.js';
import {button,area,esc,companyActivity,companyPage} from './view.js';

const maxFile=2*1024*1024;
const chunkSize=256*1024;
const categories=['Diagnóstico comercial','Processo comercial','Outros'];
const states={pending:'Em análise',reviewed:'Revisado',adjustment:'Ajuste solicitado'};
const index=req=>req.root+'/documentos';
const documentId=/^[a-f0-9-]{36}$/;
const find=(req,id)=>documentId.test(id)&&get('SELECT * FROM documents WHERE project=? AND id=?',req.project.id,id);
const attachment=(req,id)=>index(req)+'/'+id+'/baixar';
const types='.pdf,.xlsx,.csv,.jpg,.jpeg,.png';
const badge=status=>`<span class="admin-badge${status==='reviewed'?' company-active':''}">${states[status]}</span>`;
const plain=(title,body,action='')=>`<section class="admin-content"><div class="wrap"><div class="admin-heading"><h1>${title}</h1>${action}</div>${body}</div></section>`;
const asText=value=>typeof value==='string'?value.trim():'';

function validFile(name,data){
 switch(extname(name).toLowerCase()){
  case '.pdf': return data.subarray(0,5).toString()==='%PDF-';
  case '.png': return data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  case '.jpg':
  case '.jpeg': return data.subarray(0,3).equals(Buffer.from([255,216,255]));
  case '.xlsx': return data.subarray(0,4).equals(Buffer.from([80,75,3,4]))&&data.includes(Buffer.from('xl/workbook.xml'))&&data.includes(Buffer.from('[Content_Types].xml'));
  case '.csv':
   try{
    const content=new TextDecoder('utf-8',{fatal:true}).decode(data);
    return !content.includes('\0')&&/[;,\t\n]/.test(content);
   }catch{return false;}
  default: return false;
 }
}

function uploadForm(req,res){
 return `<form class="panel document-form" method="post" action="${esc(index(req))}" enctype="multipart/form-data">
  <input type="hidden" name="_csrf" value="${esc(res.locals.csrf)}">
  <label>Categoria<select name="category" required><option value="">Selecione</option>${categories.map(category=>`<option>${category}</option>`).join('')}</select></label>
  <label>Arquivo (opcional)<input type="file" name="document" accept="${types}" aria-describedby="document-formats"></label>
  <p class="admin-meta" id="document-formats">PDF, XLSX, CSV, JPG ou PNG, até 2 MB por arquivo.</p>
  ${area('note','Observação (obrigatória se não houver arquivo)','',false)}
  ${button('Enviar')} <a class="admin-action" href="${esc(index(req))}">Cancelar</a></form>`;
}

export const pendingDocumentCount=()=>get("SELECT count(*) AS total FROM documents WHERE status='pending'").total;
export function adminDocumentIndex(req,res){
 const showAll=req.query.filtro==='todos';
 const rows=all(`SELECT d.id,d.project,d.title,d.status,d.created,p.name FROM documents d
  JOIN projects p ON p.id=d.project WHERE (?=1 OR d.status='pending') ORDER BY d.created DESC,d.id DESC`, showAll?1:0);
 const filters=`<nav class="admin-tabs" aria-label="Filtrar documentos">
  <a href="/admin/documentos"${showAll?'':' aria-current="page"'}>Para analisar</a>
  <a href="/admin/documentos?filtro=todos"${showAll?' aria-current="page"':''}>Todos</a></nav>`;
 const table=rows.length?`<div class="panel admin-table" role="region" aria-label="Documentos de clientes" tabindex="0"><table>
  <thead><tr><th scope="col">Documento</th><th scope="col">Empresa</th><th scope="col">Enviado em</th><th scope="col">Situação</th><th scope="col">Ação</th></tr></thead>
  <tbody>${rows.map(row=>`<tr><td>${esc(row.title)}</td><td>${esc(row.name)}</td><td>${companyActivity(row.created)}</td><td>${badge(row.status)}</td>
   <td><a class="admin-action" href="/admin/projetos/${encodeURIComponent(row.project)}/documentos/${row.id}">${row.status==='pending'?'Analisar envio':'Ver envio'}</a></td></tr>`).join('')}</tbody></table></div>`:
  `<p>${showAll?'Nenhum documento enviado.':'Nenhum documento para analisar.'}</p>`;
 res.locals.page('Documentos',plain('Documentos',filters+table));
}

export function documents(router,admin){
 router.get('/documentos',(req,res)=>{
  const root=index(req);
  const rows=all('SELECT id, title, category, status, created FROM documents WHERE project=? ORDER BY created DESC,id DESC',req.project.id);
  const table=rows.length?`<div class="panel admin-table" role="region" aria-label="Documentos enviados" tabindex="0"><table><thead><tr><th scope="col">Documento</th><th scope="col">Categoria</th><th scope="col">Enviado em</th><th scope="col">Situação</th></tr></thead><tbody>
   ${rows.map(row=>`<tr><td><a class="admin-action" href="${esc(root+'/'+row.id)}">${esc(row.title)}</a></td><td>${esc(row.category)}</td><td>${companyActivity(row.created)}</td><td>${badge(row.status)}</td></tr>`).join('')}</tbody></table></div>`:'<p>Nenhum documento enviado.</p>';
  if(admin)return res.locals.page('Documentos',companyPage(req,'/documentos','<h2>Documentos enviados</h2>'+table));
  const canUpload=!req.clientPreview;
  const showForm=canUpload&&req.query.enviar==='1';
  const action=canUpload&&!showForm?`<a class="button" href="${esc(root)}?enviar=1">+ Enviar documento</a>`:'';
  res.locals.page('Documentos',plain('Documentos',`<p class="admin-meta">${esc(req.project.name)}</p>${showForm?uploadForm(req,res):''}${table}`,action));
 });
 router.get('/documentos/:id',(req,res)=>{
  const row=find(req,req.params.id);
  if(!row)return res.sendStatus(404);
  const root=index(req);
  const review=admin?res.locals.form(root+'/'+row.id+'/revisao',`<h2>Revisar envio</h2>${area('note','Orientação para o cliente',row.review_note,false)}
   <div class="client-actions"><button class="button" name="status" value="reviewed">Marcar como revisado</button><button class="admin-secondary" name="status" value="adjustment">Solicitar ajuste</button></div>`):'';
  const body=`<a class="admin-back" href="${esc(root)}">← Voltar a Documentos</a><div class="panel document-detail">
   <div class="document-heading"><h2>${esc(row.title)}</h2>${badge(row.status)}</div><p class="admin-meta">${esc(row.category)} · Enviado em ${companyActivity(row.created)}</p>
   ${row.note?`<h3>Observação</h3><p class="document-note">${esc(row.note)}</p>`:''}
   ${row.filename?`<a class="admin-action" href="${esc(attachment(req,row.id))}">Baixar arquivo</a>`:''}
   ${row.review_note?`<h3>Orientação da consultoria</h3><p class="document-note">${esc(row.review_note)}</p>`:''}
   </div>${review}`;
  res.locals.page('Documento',admin?companyPage(req,'/documentos',body):plain('Documento',body));
 });
 router.get('/documentos/:id/baixar',(req,res)=>{
  const row=find(req,req.params.id);
  if(!row?.filename)return res.sendStatus(404);
  const chunks=all('SELECT content FROM document_chunks WHERE document=? ORDER BY position',row.id);
  if(!chunks.length)return res.sendStatus(404);
  res.attachment(row.filename).type('application/octet-stream').send(Buffer.concat(chunks.map(chunk=>Buffer.from(chunk.content))));
 });
 if(admin){
  router.post('/documentos/:id/revisao',(req,res)=>{
   const row=find(req,req.params.id);
   if(!row)return res.sendStatus(404);
   const status=req.body?.status,note=asText(req.body?.note);
   const url=index(req)+'/'+row.id;
   if(!['reviewed','adjustment'].includes(status)||note.length>2000||status==='adjustment'&&!note)
    return res.locals.go(url,'Informe uma orientação ao solicitar ajuste.');
   run('UPDATE documents SET status=?, review_note=?, reviewed_by=?, reviewed_at=CURRENT_TIMESTAMP WHERE project=? AND id=?',status,note,req.user.email,req.project.id,row.id);
   res.locals.go(url,'Revisão registrada.');
  });
  return;
 }
 router.post('/documentos',express.raw({type:'multipart/form-data',limit:maxFile+32768,inflate:false}),async(req,res)=>{
  if(!Buffer.isBuffer(req.body))return res.sendStatus(415);
  const root=index(req);
  let submission;
  try{
   submission=await new Request('http://localhost/',{method:'POST',headers:{'Content-Type':req.get('Content-Type')},body:req.body}).formData();
  }catch{return res.status(400).send('Não foi possível ler o envio.');}
  if(!req.session.csrf||!same(submission.get('_csrf'),req.session.csrf))return res.sendStatus(403);
  const category=submission.get('category'),note=asText(submission.get('note')),file=submission.get('document');
  const hasFile=file instanceof File&&Boolean(file.name);
  if(!categories.includes(category)||note.length>2000||!hasFile&&!note)
   return res.locals.go(root+'?enviar=1','Escolha uma categoria e anexe um arquivo ou escreva uma observação.');
  let filename=null,data=null;
  if(hasFile){
   filename=file.name.replace(/[\u0000-\u001f\u007f/\\]/g,'_').trim();
   if(!filename||filename.length>200||file.size===0||file.size>maxFile)
    return res.locals.go(root+'?enviar=1','Selecione um arquivo válido de até 2 MB.');
   data=Buffer.from(await file.arrayBuffer());
   if(!validFile(filename,data))return res.locals.go(root+'?enviar=1','Use um arquivo PDF, XLSX, CSV, JPG ou PNG válido.');
  }
  const id=randomUUID();
  tx(()=>{
   run('INSERT INTO documents(id,project,category,title,filename,note,uploaded_by) VALUES(?,?,?,?,?,?,?)',
    id,req.project.id,category,filename||category,filename,note,req.user.email);
   if(data)for(let offset=0;offset<data.length;offset+=chunkSize)
    run('INSERT INTO document_chunks VALUES(?,?,?)',id,offset/chunkSize,data.subarray(offset,offset+chunkSize));
  });
  res.locals.go(root+'/'+id,'Envio recebido para análise.');
 });
}
