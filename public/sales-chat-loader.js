const root=document.querySelector('[data-sales-chat]');
if(root){
 const button=root.querySelector('[data-chat-open]');
 const status=root.querySelector('[data-chat-load-error]');
 const label=button.textContent;
 root.hidden=false;
 button.addEventListener('click',activate);

 async function activate(){
  button.removeEventListener('click',activate);
  button.disabled=true;
  button.textContent='Abrindo chat…';
  status.hidden=true;
  const style=document.createElement('link');
  style.rel='stylesheet';
  style.href='/sales-chat.css?v=2';
  try{
   const css=new Promise((resolve,reject)=>{
    style.addEventListener('load',resolve,{once:true});
    style.addEventListener('error',reject,{once:true});
    document.head.append(style);
   });
   const [{initializeSalesChat}]=await Promise.all([import('/sales-chat.js?v=4'),css]);
   initializeSalesChat(root);
  }catch{
   style.remove();
   status.textContent='Não foi possível abrir o chat. Tente novamente.';
   status.hidden=false;
   button.addEventListener('click',activate);
  }finally{
   button.textContent=label;
   button.disabled=false;
  }
 }
}
