import {rateLimit} from 'express-rate-limit';
import {randomUUID} from 'node:crypto';
import {all,get,run,tx,enqueue,save,list} from './db.js';
import {same} from './auth.js';
import {dateOK,today} from './method.js';
import {esc,input,button,billInfo,statusNames,currency,companyPage} from './view.js';
const parse=b=>b&&({...b,data:JSON.parse(b.data)});
export const bills=p=>all("SELECT * FROM bills WHERE project=? ORDER BY json_extract(data,'$.due'),rowid",p).map(parse);
const lookup=(project,id)=>parse(get('SELECT * FROM bills WHERE project=? AND id=?',project,id));
const statuses={PENDING:'pending',OVERDUE:'overdue',RECEIVED:'paid',CONFIRMED:'paid',RECEIVED_IN_CASH:'paid',REFUNDED:'refunded',REFUND_REQUESTED:'paid',REFUND_IN_PROGRESS:'paid',CHARGEBACK_REQUESTED:'refunded',CHARGEBACK_DISPUTE:'refunded',AWAITING_CHARGEBACK_REVERSAL:'refunded',DUNNING_REQUESTED:'overdue',DUNNING_RECEIVED:'paid',AWAITING_RISK_ANALYSIS:'pending'};
const serviceNames=['Diagnóstico Comercial','Implantação STAR 90'];
export const open=b=>['pending','overdue'].includes(b.status);
const canNegotiate=b=>open(b)||b.status==='draft';
export const negotiating=b=>canNegotiate(b)&&b.data.negotiating===true;
const negotiationBadge='<span class="finance-badge">Em negociação</span>';
const appUrl=process.env.ASAAS_CHECKOUT_RETURN==='1'?(process.env.APP_URL||process.env.RENDER_EXTERNAL_URL):null;
const sandbox='https://api-sandbox.asaas.com/v3';
const hosts=new Set(['sandbox.asaas.com','www.asaas.com','asaas.com','sandbox.asaas.com.br','www.asaas.com.br','asaas.com.br']);
function safeLink(link){
 try {const u=new URL(link);return u.protocol==='https:'&&hosts.has(u.hostname)&&!u.username&&!u.password?u.href:'';}
 catch{return '';}
}
async function provider(path,{method='GET',body}={}){
 if(!process.env.ASAAS_KEY)throw Error('Asaas Sandbox indisponível');
 const resp=await fetch(sandbox+path,{method,headers:{access_token:process.env.ASAAS_KEY,'Content-Type':'application/json','User-Agent':'STAR90-Dev/1.0'},body:body&&JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 if(!resp.ok){
  const error=Error('Erro Asaas');
  error.statusCode=resp.status;
  if(method==='POST'&&path==='/payments'&&[400,401,403,422].includes(resp.status)){
   const result=await resp.json().catch(()=>null);
   const item=Array.isArray(result?.errors)&&result.errors.find(entry=>typeof entry?.code==='string'&&typeof entry.description==='string');
   error.rejected=Boolean(item);
   if(item){
    const description=item.description.replace(/https?:\/\/\S+|[^\s@]+@[^\s@]+|(?:\d[. ()+/-]*){8,}|\$aact_\S+/gi,'[oculto]').slice(0,250);
    error.publicMessage=`Asaas (${resp.status}): ${description}`;
   }
   if(error.rejected&&[401,403].includes(resp.status))error.publicMessage='O Asaas recusou a autenticação. Confira ASAAS_KEY e as permissões da chave Sandbox.';
  }
  throw error;
 }
 return resp.json();
}
function reopenDraft(b,actor,details){
 return tx(()=>{
  const current=lookup(b.project,b.id);
  if(!current||current.status!=='sending'||current.updated!==b.updated||current.provider)return false;
  const data={...current.data,lastPublishError:details.message||null};
  run("UPDATE bills SET status='draft',data=?,updated=updated+1 WHERE project=? AND id=?",JSON.stringify(data),b.project,b.id);
  save(b.project,'bill',b.id,{...current.data,status:'draft',...details},actor);
  return true;
 });
}
function reconcile(b,payment,eventId,{customer=b.data.customer,linkById=false}={}){
 const reference=String(payment.externalReference||'');
 const externalLink=linkById&&!reference&&!b.provider;
 const existingLink=b.provider===payment.id&&b.data.linkedWithoutReference&&!reference;
 if(!/^pay_[\w]+$/.test(payment.id)||(!externalLink&&!existingLink&&reference!==b.id)||payment.customer!==customer||Math.round(Number(payment.value)*100)!==b.data.cents){
  throw Error('Cobrança divergente');
 }
 if(externalLink&&(payment.dueDate!==b.data.due||payment.deleted))throw Error('Cobrança divergente');
 const status=payment.deleted?'cancelled':statuses[payment.status];
 if(!status)throw Error('Status Asaas desconhecido');
 tx(()=>{
  if(eventId&&!run('INSERT OR IGNORE INTO events(id) VALUES(?)',eventId).changes)return;
  const current=lookup(b.project,b.id);
  if(current.updated!==b.updated||current.provider&&current.provider!==payment.id)throw Error('Cobrança atualizada em paralelo');
  const data={...current.data,customer,invoice:safeLink(payment.invoiceUrl),receipt:safeLink(payment.transactionReceiptUrl)};
  if(externalLink)data.linkedWithoutReference=true;
  delete data.lastPublishError;
  if(['paid','cancelled','refunded'].includes(status))delete data.negotiating;
  data.checkedAt=new Date().toISOString();
  if(status==='paid'){
   const confirmation=[payment.confirmedDate,payment.paymentDate,payment.clientPaymentDate].find(value=>typeof value==='string'&&dateOK(value.slice(0,10)));
   if(confirmation)data.paidDate=confirmation.slice(0,10);
  }
  run('UPDATE bills SET data=?,provider=?,status=?,updated=? WHERE id=?',JSON.stringify(data),payment.id,status,current.updated+1,b.id);
  if(status!==current.status)save(b.project,'bill',b.id,{status,...data},'asaas');
  if(status==='paid')enqueue('payment:'+b.id,b.project,'paymentNotice',{id:b.id,message:'O Asaas confirmou o pagamento de '+b.data.service+'.'});
 });
}
export async function handleWebhook(req,res){
 if(!process.env.ASAAS_WEBHOOK_TOKEN||!same(req.get('asaas-access-token'),process.env.ASAAS_WEBHOOK_TOKEN))return res.sendStatus(403);
 const event=req.body?.id, id=req.body?.payment?.id;
 if(typeof event!=='string'||event.length>150||typeof id!=='string'||!/^pay_[\w]+$/.test(id))return res.sendStatus(400);
 if(get('SELECT id FROM events WHERE id=?',event))return res.sendStatus(204);
 try{
  const b=parse(get('SELECT * FROM bills WHERE provider=?',id));
  if(b) reconcile(b,await provider('/payments/'+id),event);
  else {
   const p=await provider('/payments/'+id);
   const waiting=parse(get("SELECT * FROM bills WHERE id=? AND status IN ('sending','draft') AND json_extract(data,'$.customer') IS NOT NULL",String(p.externalReference||'')));
   if(waiting)reconcile(waiting,p,event);
  }
  res.sendStatus(204);
 }catch{res.sendStatus(503);}
}
const section=(title,html)=>`<section><div class="wrap"><h1>${esc(title)}</h1>${html}</div></section>`;
const centsFrom=value=>{
 if(typeof value!=='string'||!/^\d{1,7}([,.]\d{1,2})?$/.test(value))return 0;
 const [reais,cents='']=value.replace(',','.').split('.');
 return Number(reais)*100+Number(cents.padEnd(2,'0'));
};
export function finance(router,admin){
 if(admin){
  const customerPath='/asaas/cliente';
  const validCustomer=id=>typeof id==='string'&&/^cus_[a-zA-Z0-9]+$/.test(id);
  const limit=rateLimit({windowMs:15*60000,limit:30});
  function customerPage(req,res,{name='',customers,message}={}){
   const url=req.root+customerPath;
   const search=res.locals.form(url,input('name','Nome do cliente no Asaas Sandbox',name)+button('Buscar cliente'));
   const results=customers?.map(({id,name})=>res.locals.form(url+'/vincular',
    `<p><strong>${esc(name)}</strong> · ${esc(id)}</p><input type="hidden" name="customer" value="${esc(id)}">`+button('Vincular à empresa')
   )).join('');
   res.locals.page('Cliente Asaas Sandbox',section('Cliente Asaas Sandbox',
    `<p>Empresa no portal: <strong>${esc(req.project.name)}</strong></p>`+
    (message?`<p class="notice" role="status">${esc(message)}</p>`:'')+search+(results||'')+
    `<p><a href="${req.root}">Voltar à empresa</a></p>`));
  }
  router.get(customerPath,(req,res)=>customerPage(req,res));
  router.post(customerPath,limit,async(req,res)=>{
   const name=typeof req.body.name==='string'?req.body.name.trim():'';
   if(!name||name.length>120)return customerPage(req,res,{message:'Informe um nome com até 120 caracteres.'});
   if(!process.env.ASAAS_KEY)return customerPage(req,res,{name,message:'Adicione a chave ASAAS_KEY do Sandbox no Render.'});
   try{
    const result=await provider('/customers?'+new URLSearchParams({name,limit:'20'}));
    const customers=result.data.filter(c=>validCustomer(c.id)&&typeof c.name==='string').map(({id,name})=>({id,name}));
    const message=customers.length?(result.hasMore?'Mostrando os primeiros resultados. Refine o nome para localizar outros clientes.':''): 'Nenhum cliente encontrado. Confira o nome cadastrado no Sandbox.';
    customerPage(req,res,{name,customers,message});
   }catch(error){
    const message=[401,403].includes(error.statusCode)?'O Asaas recusou a chave. Confira a variável ASAAS_KEY do Sandbox no Render.':'Não foi possível consultar o Asaas Sandbox. Tente novamente.';
    customerPage(req,res,{name,message});
   }
  });
  router.post(customerPath+'/vincular',limit,async(req,res)=>{
   const id=req.body.customer;
   if(!validCustomer(id))return res.sendStatus(400);
   try{
    const customer=await provider('/customers/'+id);
    if(customer.id!==id||customer.deleted)throw Error('Cliente indisponível');
    tx(()=>{
     const before=get('SELECT customer FROM projects WHERE id=?',req.project.id);
     if(before?.customer===id)return;
     run('UPDATE projects SET customer=? WHERE id=?',id,req.project.id);
     save(req.project.id,'asaasCustomer','main',{customer:id},req.user.email);
    });
    res.locals.go(req.root,'Cliente Asaas Sandbox vinculado.');
   }catch{
    customerPage(req,res,{message:'O cliente não pôde ser validado no Asaas Sandbox. Faça uma nova busca.'});
   }
  });
 }
 router.get('/financeiro',(req,res)=>{
  const root=req.root+'/financeiro';
  const visible=bills(req.project.id).filter(b=>admin||!['draft','sending'].includes(b.status));
  const groups=[
   {id:'em-aberto',title:'Em aberto',rows:visible.filter(b=>open(b)&&!negotiating(b))},
   {id:'ja-pago',title:'Já pago',rows:visible.filter(b=>b.status==='paid')},
   {id:'em-negociacao',title:'Em negociação',rows:visible.filter(negotiating)}
  ];
  const remaining=visible.filter(b=>!open(b)&&b.status!=='paid'&&!negotiating(b));
  const summary=groups.map(({id,title,rows})=>`<a class="panel finance-summary" href="#${id}"><span>${title}</span><strong>${currency(rows.reduce((sum,b)=>sum+b.data.cents,0))}</strong><span class="muted">${rows.length} ${rows.length===1?'cobrança':'cobranças'}</span></a>`).join('');
  const renderBill=b=>`<li class="finance-row"><div>${billInfo(b)} ${negotiating(b)?negotiationBadge:''}</div><a href="${root}/${b.id}">${admin?'Consultar cobrança':open(b)?'Pagar agora':'Ver detalhes'}</a></li>`;
  const renderGroup=({id,title,rows})=>`<section class="panel finance-group" id="${id}"><h2>${title}</h2>${rows.length?`<ul>${rows.map(renderBill).join('')}</ul>`:'<p class="muted">Nenhuma cobrança nesta seção.</p>'}</section>`;
  let html=`${admin?'<p><a href="/admin/financeiro">Todas as cobranças</a></p>':`<p><a class="button" href="${esc(root)}/tributos">Análise tributária</a></p>`}<p class="muted">Asaas Sandbox · Ambiente de teste</p><div class="grid three">${summary}</div>${groups.map(renderGroup).join('')}`;
  if(remaining.length)html+=renderGroup({id:'outros-status',title:'Outros status',rows:remaining});
  if(admin) html+=res.locals.form(root,`<h2 id="nova-cobranca">Cadastro de obrigação</h2><label>Serviço<select name="service">${serviceNames.map(s=>'<option>'+s+'</option>').join('')}</select></label>${input('reference','Referência única da obrigação no contrato')}${input('amount','Valor em reais')}${input('due','Vencimento','','date')}${input('installment','Sequência da parcela (opcional)','','text',false)}<label>Pagamento<select name="method"><option value="PIX">Pix</option><option value="UNDEFINED">Escolha na fatura</option></select></label>${button('Salvar para revisão')}`);
  res.locals.page('Financeiro',admin?companyPage(req,'/financeiro',`<a class="admin-back" href="${esc(req.root)}">← Voltar à ficha da empresa</a><h2>Financeiro</h2>${html}`):section('Financeiro',html));
 });
 router.post('/financeiro',(req,res)=>{
  if(!admin)return res.sendStatus(403);
  const {service,due,method,reference,installment}=req.body;
  const cents=centsFrom(req.body.amount);
  const ref=typeof reference==='string'?reference.trim().toLowerCase():'';
  if(!cents||!dateOK(due)||!ref||ref.length>200||!serviceNames.includes(service)||!['PIX','UNDEFINED'].includes(method))return res.locals.go(req.root+'/financeiro','Confira os dados da cobrança.');
  const id=tx(()=>{
   const existing=bills(req.project.id).find(b=>b.data.reference===ref);
   if(existing)return existing.id;
   const id=randomUUID(),data={service,due,method,reference:ref,cents,installment:typeof installment==='string'?installment.trim().slice(0,50):''};
   run('INSERT INTO bills(id,project,data) VALUES(?,?,?)',id,req.project.id,JSON.stringify(data));
   save(req.project.id,'bill',id,{...data,status:'draft'},req.user.email);
   return id;
  });
  res.locals.go(req.root+'/financeiro/'+id);
 });
 router.get('/financeiro/:id',async(req,res)=>{
  const b=lookup(req.project.id,req.params.id),url=req.root+'/financeiro/'+req.params.id;
  if(!b||(!admin&&['draft','sending'].includes(b.status)))return res.sendStatus(404);
  let html=`<div class="panel"><p><strong>Ambiente de teste · Asaas Sandbox</strong></p><p>${billInfo(b)} ${negotiating(b)?negotiationBadge:''}</p>${b.data.paidDate&&b.status==='paid'?`<p>Pagamento confirmado em ${esc(b.data.paidDate.split('-').reverse().join('/'))}.</p>`:''}${admin&&b.provider?`<p>ID Asaas: <code>${esc(b.provider)}</code></p>`:''}${b.data.receipt&&b.status==='paid'?`<a href="${esc(b.data.receipt)}" rel="noreferrer">Abrir comprovante de pagamento</a><p>A nota fiscal é emitida separadamente.</p>`:''}`;
  if(req.query.retorno&&open(b))html+='<p role="status">Aguardando confirmação</p>';
  if(!admin&&!req.clientPreview&&open(b)){
   html+=res.locals.form(url+'/atualizar',button('Consultar confirmação'),'');
   if(b.data.method==='PIX'){
    try{
     const pix=await provider('/payments/'+b.provider+'/pixQrCode');
     if(!/^[a-zA-Z0-9+/=]+$/.test(pix.encodedImage)||typeof pix.payload!=='string')throw Error('Pix sem dados');
     html+=`<h2>Pagamento via Pix</h2><img class="qr" src="data:image/png;base64,${pix.encodedImage}" alt="QR Code Pix da cobrança"><p>Validade informada pelo Asaas · ${esc(pix.expirationDate)} (São Paulo)</p><label for="pix">Pix Copia e Cola</label><textarea id="pix" readonly>${esc(pix.payload)}</textarea><button class="button" type="button" data-copy="pix">Copiar código Pix</button><p role="status"></p>`;
    }catch{html+='<p>Pix indisponível no momento. Consulte novamente em alguns minutos.</p>';}
   }
   if(b.data.invoice)html+=`<p><a class="button" href="${esc(b.data.invoice)}" rel="noreferrer">Abrir fatura Asaas</a></p>`;
  }
  if(admin){
   if(canNegotiate(b))html+=res.locals.form(url+'/negociacao',
    `<input type="hidden" name="action" value="${negotiating(b)?'close':'start'}">`+
    button(negotiating(b)?'Encerrar negociação':'Marcar em negociação'),'');
   if(b.status==='draft'){
    if(b.data.lastPublishError)html+=`<p role="status">${esc(b.data.lastPublishError)}</p>`;
    html+=`<details><summary>Editar vencimento e valor do rascunho</summary>`+
     res.locals.form(url+'/editar',`<input type="hidden" name="version" value="${b.updated}">`+
      input('amount','Valor em reais',(b.data.cents/100).toFixed(2).replace('.',','))+
      input('due','Vencimento',b.data.due,'date')+button('Salvar alterações'),'')+'</details>';
   }
   if(['draft','sending'].includes(b.status))html+=res.locals.form(url+'/publicar',button(b.status==='sending'?'Conciliar tentativa anterior':'Aprovar e publicar cobrança'),'');
   if(!b.provider&&['draft','sending'].includes(b.status))html+=`<details><summary>Consultar cobrança existente</summary><p>Consulte pela referência deste registro. Se a cobrança veio de fora do portal, informe o ID Asaas (pay_...). A consulta só vincula uma cobrança compatível e não cria outra.</p>`+
    res.locals.form(url+'/consultar',input('payment','ID da cobrança no Asaas (opcional)','','text',false)+button('Consultar no Asaas Sandbox'),'')+'</details>';
   if(b.status==='sending')html+=`<details><summary>Asaas recusou a criação</summary><p>Use esta opção somente se o log do POST original confirmar a recusa desta cobrança. Referência da cobrança: <code>${esc(b.id)}</code>.</p>`+
    res.locals.form(url+'/reabrir',input('log','Número do log da recusa no Asaas Sandbox')+
      '<label class="check"><input type="checkbox" name="confirmed" required> Conferi que o POST desta referência foi recusado.</label>'+
      button('Voltar a rascunho'),'')+'</details>';
   if(open(b))html+=res.locals.form(url+'/cancelar',button('Cancelar no Asaas'),'');
   if(b.provider) html+=res.locals.form(url+'/atualizar',button('Consultar Asaas'),'');
   html+='<h3>Histórico</h3>'+listBill(b).map(e=>`<p>${esc(({negotiation_started:'Negociação iniciada',negotiation_closed:'Negociação encerrada'})[e.reason]||statusNames[e.status]||e.status)} · ${esc(e.actor)} · ${esc(e.at)} UTC</p>`).join('');
  }
  const content=html+'</div><a href="'+req.root+'/financeiro">Voltar ao financeiro</a>';
  res.locals.page('Cobrança',admin?companyPage(req,'/financeiro','<h2>Cobrança</h2>'+content):section('Cobrança',content));
 });
 router.post('/financeiro/:id/negociacao',(req,res)=>{
  if(!admin)return res.sendStatus(403);
  const {action}=req.body;
  if(action!=='start'&&action!=='close')return res.sendStatus(400);
  const changed=tx(()=>{
   const b=lookup(req.project.id,req.params.id);
   if(!b||!canNegotiate(b))return false;
   const active=action==='start';
   if(negotiating(b)===active)return true;
   const data={...b.data,negotiating:active};
   run('UPDATE bills SET data=?,updated=updated+1 WHERE project=? AND id=?',JSON.stringify(data),b.project,b.id);
   save(b.project,'bill',b.id,{...data,status:b.status,reason:active?'negotiation_started':'negotiation_closed'},req.user.email);
   return true;
  });
  if(!changed)return res.sendStatus(409);
  res.locals.go(req.root+'/financeiro/'+req.params.id,action==='start'?'Cobrança marcada em negociação.':'Negociação encerrada.');
 });
 router.post('/financeiro/:id/editar',(req,res)=>{
  if(!admin)return res.sendStatus(403);
  const url=req.root+'/financeiro/'+req.params.id;
  const cents=centsFrom(req.body.amount),due=req.body.due;
  if(!cents||typeof due!=='string'||!dateOK(due)||due<today())return res.locals.go(url,'Informe um valor válido e um vencimento a partir de hoje.');
  const edited=tx(()=>{
   const b=lookup(req.project.id,req.params.id);
   if(!b||b.status!=='draft'||b.provider||String(b.updated)!==req.body.version)return false;
   const data={...b.data,cents,due};
   delete data.lastPublishError;
   run('UPDATE bills SET data=?,updated=updated+1 WHERE project=? AND id=?',JSON.stringify(data),b.project,b.id);
   save(b.project,'bill',b.id,{...data,status:'draft',reason:'draft_edited'},req.user.email);
   return true;
  });
  res.locals.go(url,edited?'Rascunho atualizado.':'O registro mudou. Reabra a cobrança antes de editar.');
 });
 router.post('/financeiro/:id/publicar',async(req,res)=>{
  if(!admin)return res.sendStatus(403);
  const project=req.project,url=req.root+'/financeiro/'+req.params.id;
  if(!process.env.ASAAS_KEY||!project.customer)return res.locals.go(url,'Configure o cliente e a chave Asaas Sandbox.');
  const attempt=tx(()=>{
   const b=lookup(project.id,req.params.id);
   if(!b||!['draft','sending'].includes(b.status))return null;
   if(b.status==='sending')return {b,create:false};
   if(b.data.due<today())return {expired:true};
   b.data.customer=project.customer;
   run("UPDATE bills SET status='sending',data=?,updated=updated+1 WHERE id=?",JSON.stringify(b.data),b.id);
   save(b.project,'bill',b.id,{status:'sending',...b.data},req.user.email);
   return {b:lookup(project.id,b.id),create:true};
  });
  if(!attempt)return res.sendStatus(409);
  if(attempt.expired)return res.locals.go(url,'O vencimento da obrigação já passou. Revise o acordo.');
  const {b,create}=attempt;
  let submitted=false;
  try{
   const matches=await provider('/payments?externalReference='+encodeURIComponent(b.id));
   if(matches.data?.length===1&&matches.hasMore!==true){reconcile(b,matches.data[0]);}
   else if(matches.data?.length===0&&matches.hasMore!==true&&create){
    const customer=await provider('/customers/'+b.data.customer).catch(error=>{
     error.beforeCreation='Não foi possível validar o cliente vinculado no Asaas Sandbox. Confira o vínculo e a chave antes de tentar novamente.';
     throw error;
    });
    if(customer.id!==b.data.customer||customer.deleted){
     const message='O cliente vinculado não está disponível no Asaas Sandbox. Atualize o vínculo antes de publicar.';
     reopenDraft(b,req.user.email,{reason:'customer_unavailable',message});
     return res.locals.go(url,message);
    }
    if(!String(customer.cpfCnpj||'').replace(/\D/g,'')){
     const message='O cliente vinculado está sem CPF ou CNPJ no Asaas Sandbox. Complete o cadastro de teste antes de publicar.';
     reopenDraft(b,req.user.email,{reason:'missing_document',message});
     return res.locals.go(url,message);
    }
    submitted=true;
    const payment=await provider('/payments',{method:'POST',body:{customer:b.data.customer,billingType:b.data.method,value:b.data.cents/100,dueDate:b.data.due,description:b.data.service,externalReference:b.id,...(appUrl?.startsWith('https://')?{callback:{successUrl:appUrl+'/cliente/financeiro/'+b.id+'?retorno=1',autoRedirect:true}}:{})}});
    reconcile(b,payment);
   }else return res.locals.go(url,'Envio anterior em conciliação. Verifique a referência no Asaas antes de intervir.');
   res.locals.go(url,'Cobrança publicada no Sandbox.');
  }catch(error){
   if(create&&error.rejected){
    const message=error.publicMessage;
    if(reopenDraft(b,req.user.email,{reason:'provider_rejection',message}))return res.locals.go(url,message);
   }
   // A failure before the POST is safe to retry only if the lookup already proved an empty result.
   if(create&&!submitted&&error.beforeCreation&&reopenDraft(b,req.user.email,{reason:'customer_check_failed',message:error.beforeCreation})){
    return res.locals.go(url,error.beforeCreation);
   }
   return res.locals.go(url,'A resposta do Sandbox não foi confirmada. Use a conciliação da mesma cobrança.');
  }
 });
 router.post('/financeiro/:id/reabrir',async(req,res)=>{
  if(!admin)return res.sendStatus(403);
  const b=lookup(req.project.id,req.params.id),url=req.root+'/financeiro/'+req.params.id;
  if(!b||b.status!=='sending'||b.provider)return res.sendStatus(409);
  const log=req.body.log;
  if(req.body.confirmed!=='on'||typeof log!=='string'||!/^\d{1,30}$/.test(log))return res.locals.go(url,'Informe o número do log que confirma a recusa.');
  try{
   const matches=await provider('/payments?externalReference='+encodeURIComponent(b.id));
   if(matches.data?.length===1){
    reconcile(b,matches.data[0]);
    return res.locals.go(url,'Cobrança original localizada no Asaas Sandbox.');
   }
   if(matches.data?.length===0&&matches.hasMore!==true&&reopenDraft(b,req.user.email,{reason:'operator_confirmed_rejection',log})){
    return res.locals.go(url,'Cobrança reaberta como rascunho. Corrija os dados antes de publicar.');
   }
  }catch{}
  res.locals.go(url,'A cobrança segue em conciliação. Não foi possível confirmar a reabertura.');
 });
 router.post('/financeiro/:id/consultar',async(req,res)=>{
  if(!admin)return res.sendStatus(403);
  const b=lookup(req.project.id,req.params.id);
  if(!b||b.provider||!['draft','sending'].includes(b.status))return res.sendStatus(409);
  const url=req.root+'/financeiro/'+b.id;
  const id=typeof req.body.payment==='string'?req.body.payment.trim():'';
  if(id&&!/^pay_[\w]{1,80}$/.test(id))return res.locals.go(url,'Informe o ID da cobrança no Asaas, que começa com pay_.');
  const customer=b.data.customer||req.project.customer;
  if(!customer||!process.env.ASAAS_KEY)return res.locals.go(url,'Configure o cliente e a chave Asaas Sandbox.');
  try{
   const matches=id?[await provider('/payments/'+id)]:(await provider('/payments?externalReference='+encodeURIComponent(b.id))).data;
   if(matches?.length!==1||!matches[0])return res.locals.go(url,'A busca pela referência não encontrou uma única cobrança. Confira o ID no Asaas e tente a consulta por ID.');
   const payment=matches[0];
   if(id&&payment.id!==id)throw Error('Cobrança divergente');
   reconcile(b,payment,undefined,{customer,linkById:Boolean(id)});
   return res.locals.go(url,'Status da cobrança existente atualizado pelo Asaas Sandbox.');
  }catch(error){
   if(error.message==='Cobrança divergente')return res.locals.go(url,'Os dados da fatura no Asaas divergem deste registro. Confira a referência, o cliente, o valor e o vencimento.');
   if(error.statusCode===404)return res.locals.go(url,'Cobrança não encontrada no Asaas Sandbox.');
   if(error.code?.startsWith?.('SQLITE_CONSTRAINT'))return res.locals.go(url,'A cobrança do Asaas já está vinculada a outro registro.');
   return res.locals.go(url,'Não foi possível consultar a cobrança no Asaas Sandbox.');
  }
 });
 router.post('/financeiro/:id/atualizar',async(req,res)=>{
  const b=lookup(req.project.id,req.params.id);
  if(!b?.provider)return res.sendStatus(404);
  try{reconcile(b,await provider('/payments/'+b.provider));}
  catch{return res.locals.go(req.root+'/financeiro/'+b.id+'?retorno=1','Não foi possível consultar o Asaas agora.');}
  res.locals.go(req.root+'/financeiro/'+b.id+'?retorno=1',admin?'Status consultado no Asaas Sandbox.':undefined);
 });
 router.post('/financeiro/:id/cancelar',async(req,res)=>{
  if(!admin)return res.sendStatus(403);
  const b=lookup(req.project.id,req.params.id);
  if(!b?.provider||!open(b))return res.sendStatus(404);
  try{
   await provider('/payments/'+b.provider,{method:'DELETE'});
   reconcile(b,{id:b.provider,externalReference:b.id,customer:b.data.customer,value:b.data.cents/100,deleted:true,status:'PENDING'});
   res.locals.go(req.root+'/financeiro/'+b.id,'Cobrança cancelada.');
  }catch{return res.locals.go(req.root+'/financeiro/'+b.id,'Consulte o status antes de repetir o cancelamento.');}
 });
}
function listBill(b){
 return all("SELECT data,actor,at FROM history WHERE project=? AND kind='bill' AND key=? ORDER BY id DESC",b.project,b.id).map(row=>({...JSON.parse(row.data),actor:row.actor,at:row.at}));
}
