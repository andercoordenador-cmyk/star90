export function initializeSalesChat(root){
 const find=selector=>root.querySelector(selector);
 const panel=find('#sales-chat-panel');
 const opener=find('[data-chat-open]');
 const log=find('.sales-chat-log');
 const input=find('#sales-chat-message');
 const send=find('[data-chat-send]');
 const status=find('[data-chat-status]');
 const consent=find('[data-chat-consent]');
 const qualify=find('[data-chat-qualify]');
 const handoff=find('[data-chat-handoff]');
 const unavailable='Não consegui responder por aqui agora. Se quiser deixar seu contato para a equipe comercial, escolha “Falar com uma pessoa”.';
 const fields={
  name:['Como posso chamar você?',value=>value.length>=2&&value.length<=160],
  company:['Qual é o nome da sua empresa?',value=>value.length>=2&&value.length<=160],
  challenge:['Qual desafio comercial você quer resolver?',value=>value.length>=2&&value.length<=600,'Informe seu desafio, por exemplo, “vendas” ou “acompanhar propostas”.'],
  timeframe:['Em que prazo você gostaria de começar?',value=>value.length>=2&&value.length<=160],
  email:['Qual e-mail a equipe pode usar para conversar com você?',value=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)&&value.length<=254],
  phone:['Qual telefone ou WhatsApp a equipe pode usar?',value=>/^[+0-9(). -]+$/.test(value)&&/^\d{10,15}$/.test(value.replace(/\D/g,''))&&value.length<=30]
 };
 let step=0,queue=[],draft=null,opened=false,busy=false,requestedHuman=false;
 const append=(text,visitor=false)=>{
  const item=document.createElement('p');
  item.textContent=text;
  if(visitor)item.className='sales-chat-visitor';
  log.append(item);
  log.scrollTop=log.scrollHeight;
  return item;
 };
 const request=(path,data)=>fetch('/api/chat-comercial/'+path,{
  method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({...data,_csrf:root.dataset.csrf})
 });
 function showLinks(links=[]){
  for(const {label,url} of links){
   const link=document.createElement('a');
   link.href=url;
   link.textContent=label;
   log.append(link);
  }
  log.scrollTop=log.scrollHeight;
 }
 function setBusy(value,message=''){
  busy=value;
  input.disabled=send.disabled=value||!consent.hidden;
  status.textContent=message;
 }
 function open(){
  panel.hidden=false;
  opener.setAttribute('aria-expanded','true');
  input.focus();
  if(!opened){
   opened=true;
   void request('eventos',{event:'chat_aberto'}).catch(()=>{});
  }
 }
 function close(){
  panel.hidden=true;
  opener.setAttribute('aria-expanded','false');
  opener.focus();
 }
 function explainConsent(human){
  if(draft){
   if(!busy){
    status.textContent=step===queue.length?'Pressione Enviar para tentar registrar sua solicitação novamente.':'Sua solicitação já está em andamento. Responda à pergunta acima para continuar.';
    input.focus();
   }
   return false;
  }
  if(!consent.hidden)return false;
  requestedHuman=human;
  consent.hidden=false;
  input.disabled=send.disabled=true;
  find('[data-chat-accept]').focus();
  return true;
 }
 opener.addEventListener('click',()=>panel.hidden?open():close());
 find('[data-chat-close]').addEventListener('click',close);
 panel.addEventListener('keydown',event=>{if(event.key==='Escape')close();});
 qualify.addEventListener('click',()=>explainConsent(false));
 handoff.addEventListener('click',async()=>{
  if(!explainConsent(true))return;
  try{
   const response=await request('eventos',{event:'handoff_humano'});
   if(response.ok)showLinks((await response.json()).links);
  }catch{}
 });
 find('[data-chat-cancel]').addEventListener('click',()=>{
  consent.hidden=true;
  input.disabled=send.disabled=busy;
  status.textContent='';
  input.focus();
 });
 find('[data-chat-accept]').addEventListener('click',()=>{
  if(consent.hidden||draft)return;
  if(busy){status.textContent='Aguarde a resposta para continuar.';return;}
  draft={id:crypto.randomUUID(),human:requestedHuman,consent:true,phone:'',company:'',timeframe:''};
  queue=requestedHuman?['name','challenge','email']:['name','company','challenge','timeframe','email','phone'];
  step=0;
  consent.hidden=true;
  input.disabled=send.disabled=busy;
  append(fields[queue[step]][0]);
  input.focus();
 });

 async function saveLead(){
  setBusy(true,'Registrando sua solicitação…');
  try{
   const response=await request('lead',draft);
   const result=await response.json();
   if(!response.ok){
    append(result.error||'Não foi possível registrar agora. Tente novamente.');
    if(response.status===422){step=0;append(fields[queue[step]][0]);}
    else append('Pressione Enviar para tentar novamente.');
    return;
   }
   draft=null;
   append(result.text);
   showLinks(result.links);
  }catch{
   append('Não foi possível registrar agora. Pressione Enviar para tentar novamente.');
  }finally{
   setBusy(false);
   if(!panel.hidden)input.focus();
  }
 }

 async function answer(message){
  setBusy(true,'Digitando…');
  let reply=null;
  try{
   const response=await request('mensagem',{message});
   if(!response.headers.get('content-type')?.includes('application/x-ndjson')){
    const result=await response.json();
    append(result.text||result.error||unavailable);
    return;
   }
   const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
   let pending='';
   for(;;){
    const {value,done}=await reader.read();
    if(done)break;
    pending+=value;
    const lines=pending.split('\n');
    pending=lines.pop();
    for(const line of lines){
     const event=JSON.parse(line);
     if(event.delta){
      reply??=append('');
      reply.textContent+=event.delta;
      log.scrollTop=log.scrollHeight;
     }
     if(event.error){
      if(reply)reply.textContent=event.error;
      else reply=append(event.error);
     }
    }
   }
   if(!reply)append(unavailable);
  }catch{
   if(reply)reply.textContent=unavailable;
   else append(unavailable);
  }finally{
   setBusy(false);
   if(!panel.hidden)input.focus();
  }
 }

 function submit(){
  if(busy||!consent.hidden)return;
  if(draft&&step===queue.length){void saveLead();return;}
  const message=input.value.trim();
  if(!message)return;
  if(draft){
   const field=queue[step];
   if(!fields[field][1](message)){
    status.textContent=fields[field][2]||'Confira o formato da resposta e tente novamente.';
    return;
   }
   draft[field]=message;
   append('Resposta recebida.',true);
   input.value='';
   status.textContent='';
   step++;
   if(step===queue.length)void saveLead();
   else append(fields[queue[step]][0]);
   return;
  }
  append(message,true);
  input.value='';
  void answer(message);
 }
 send.addEventListener('click',submit);
 input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();submit();}});
 open();
}
