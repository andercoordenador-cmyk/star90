function updateSearchLinks(container){
 const google=container.querySelector('[data-outbound-google]');
 const maps=container.querySelector('[data-outbound-maps]');
 if(!google||!maps)return;
 const query=[...container.querySelectorAll('input[name="segment"], input[name="region"]')].map(input=>input.value.trim()).filter(Boolean).join(' ');
 google.href=query?'https://www.google.com/search?q='+encodeURIComponent(query):'https://www.google.com/';
 maps.href=query?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(query):'https://www.google.com/maps';
}

const searchForm=document.querySelector('.outbound-search');
if(searchForm){
 const submit=searchForm.querySelector('button[type="submit"]');
 const progress=searchForm.querySelector('[data-outbound-progress]');
 const initiallyDisabled=submit.disabled;
 searchForm.addEventListener('input',()=>updateSearchLinks(searchForm));
 searchForm.querySelectorAll('[data-catalog-segment]').forEach(option=>{
  option.addEventListener('click',()=>{
   searchForm.elements.segment.value=option.dataset.catalogSegment;
   searchForm.elements.region.value=option.dataset.catalogRegion;
   updateSearchLinks(searchForm);
   if(!submit.disabled)submit.focus();
  });
 });
 searchForm.addEventListener('submit',event=>{
  if(submit.disabled){event.preventDefault();return;}
  submit.disabled=true;
  progress.hidden=false;
 });
 window.addEventListener('pageshow',()=>{
  submit.disabled=initiallyDisabled;
  progress.hidden=true;
  updateSearchLinks(searchForm);
  if(location.hash==='#cadastro-prospeccao')document.querySelector('#cadastro-prospeccao').open=true;
  if(location.hash==='#resultados')document.querySelector('#resultados')?.focus({preventScroll:true});
 });
}
const shortcuts=document.querySelector('[data-outbound-web-links]');
shortcuts?.addEventListener('input',()=>updateSearchLinks(shortcuts));

document.querySelector('a[href="#outbound-channel"]')?.addEventListener('click',()=>{
 const field=document.querySelector('#outbound-channel');
 field.closest('details').open=true;
 field.querySelector('input').focus({preventScroll:true});
});

const composer=document.querySelector('.outbound-cadence-compose');
if(composer){
 const draft=composer.elements.draft;
 document.querySelector('form[action$="/canal-publicado"]')?.addEventListener('submit',event=>{
  for(const field of ['draft','revision']){
   const input=event.currentTarget.querySelector('input[name="'+field+'"]')||document.createElement('input');
   input.type='hidden';
   input.name=field;
   input.value=composer.elements[field].value;
   if(!input.isConnected)event.currentTarget.append(input);
  }
 });
 const message=()=>draft.value.trim()+'\n\n'+composer.querySelector('[data-cadence-footer]').value;
 const external=composer.querySelector('[data-cadence-external]');
 const recipient=composer.querySelector('[data-cadence-recipient]').value;
 if(external&&recipient)external.addEventListener('click',()=>{
  external.href='mailto:'+encodeURIComponent(recipient)+'?'+new URLSearchParams({
   subject:'Diagnóstico comercial | AM Consultoria',body:message()
  }).toString().replaceAll('+','%20');
 });
 composer.querySelector('[data-cadence-copy]')?.addEventListener('click',async()=>{
  const status=composer.querySelector('[data-cadence-copy-status]');
  try{
   await navigator.clipboard.writeText(message());
   status.textContent='Rascunho copiado.';
  }catch{
   const fallback=composer.querySelector('[data-cadence-copy-fallback]')||document.createElement('textarea');
   fallback.dataset.cadenceCopyFallback='';
   fallback.readOnly=true;
   fallback.rows=6;
   fallback.setAttribute('aria-label','Mensagem completa para copiar');
   fallback.value=message();
   if(!fallback.isConnected)status.after(fallback);
   fallback.focus();
   fallback.select();
   status.textContent='Copie a mensagem completa no campo selecionado.';
  }
 });
 composer.addEventListener('submit',event=>{
  const send=event.submitter;
  if(composer.dataset.sending){event.preventDefault();return;}
  if(!send?.matches('[data-cadence-send]'))return;
  const consent=composer.elements.consent;
  const progress=composer.querySelector('[data-cadence-progress]');
  if(consent.value.trim().length<8){
   event.preventDefault();
   progress.textContent='Informe como a empresa autorizou receber o e-mail.';
   progress.hidden=false;
   consent.focus();
   return;
  }
  composer.dataset.sending='true';
  send.setAttribute('aria-disabled','true');
  send.textContent='Enviando…';
  progress.textContent='Enviando…';
  progress.hidden=false;
 });
 window.addEventListener('pageshow',()=>{
  delete composer.dataset.sending;
  const send=composer.querySelector('[data-cadence-send]');
  if(send){send.removeAttribute('aria-disabled');send.textContent='Enviar e iniciar cadência';}
  composer.querySelector('[data-cadence-progress]').hidden=true;
 });
}
async function refreshCadence(){
 const panel=document.querySelector('[data-cadence-state]');
 if(!panel)return;
 if(!panel.contains(document.activeElement)&&document.visibilityState==='visible'){
  try{
   const response=await fetch(panel.dataset.cadenceState,{headers:{Accept:'text/html'},cache:'no-store'});
   if(response.ok&&!response.redirected){
    const html=new DOMParser().parseFromString(await response.text(),'text/html');
    const next=html.querySelector('.outbound-cadence-state');
    if(next&&!panel.contains(document.activeElement)&&next.outerHTML!==panel.outerHTML)panel.replaceWith(next);
   }
  }catch{}
 }
 window.setTimeout(refreshCadence,8000);
}
if(document.querySelector('[data-cadence-state]'))window.setTimeout(refreshCadence,8000);
