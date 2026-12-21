'use strict';

const form=document.querySelector('.sdr-config');
if(form){
 const $=(root,selector)=>root.querySelector(selector);
 const items=(root,selector)=>Array.from(root.querySelectorAll(selector));
 const questions=$(form,'[data-sdr-questions]');
 const stages=$(form,'[data-sdr-stages]');
 $(form,'[data-add-question]').addEventListener('click',()=>{
  if(questions.children.length>=12)return;
  questions.append($(form,'[data-question-template]').content.cloneNode(true));
  questions.lastElementChild.querySelector('input').focus();
 });
 questions.addEventListener('click',event=>{
  const button=event.target.closest('[data-remove-question]');
  if(button&&questions.children.length>1)button.closest('[data-sdr-question]').remove();
 });
 $(form,'[data-add-stage]').addEventListener('click',()=>{
  if(stages.children.length>=25)return;
  const row=stages.firstElementChild.cloneNode(true);
  row.dataset.id='stage-'+crypto.randomUUID();
  $(row,'[data-order]').value=stages.children.length+1;
  $(row,'[data-stage-name]').value='';
  stages.append(row);
  $(row,'[data-stage-name]').focus();
 });
 $(form,'[data-momento]').addEventListener('click',()=>{
  questions.replaceChildren();
  for(const [id,label] of Object.entries({nome:'Como posso chamar você?',estabelecimento:'Qual é o nome do estabelecimento?',uso:'A compra é para uso próprio ou revenda?',produto:'Quais produtos interessam a você?',tamanho:'Qual gramatura ou tamanho você procura?',quantidade:'Qual a quantidade desejada?',modelo:'Prefere produtos personalizados ou padronizados?'})){
   const row=$(form,'[data-question-template]').content.cloneNode(true);
   $(row,'[data-key]').value=id;
   $(row,'[data-question]').value=label;
   questions.append(row);
  }
  questions.closest('details').open=true;
 });
 for(const section of items(form,'[data-editor]')){
  section.addEventListener('click',event=>{
   if(event.target.closest('[data-delete]'))event.target.closest('[data-line]').remove();
   if(event.target.closest('[data-append]')){
    const list=$(section,'[data-list]');
    if(list.children.length<(section.dataset.editor==='agents'?4:20))list.append($(section,'template').content.cloneNode(true));
   }
  });
 }
 const collect=key=>items(form,'[data-editor="'+key+'"] [data-line]').map(line=>Object.fromEntries(
  items(line,'[data-prop]').map(el=>[el.dataset.prop,el.type==='number'?Number(el.value):el.value])));
 const rules=selector=>Object.fromEntries(items(form,selector+' select').map(field=>[field.name,field.value]));
 form.addEventListener('submit',()=>{
  form.elements.settings.value=JSON.stringify({
   inside:{agents:collect('agents'),rules:collect('rules'),video:form.elements.video.value,distribution:form.elements.distribution.value,enabled:form.elements.inside.checked,segment:form.elements.segment.value,icp:form.elements.icp.value,
    greeting:form.elements.greeting.value,holidays:form.elements.holidays.value.split(/\s+/).filter(Boolean),
    secondMinutes:Number(form.elements.second.value),mqlOnWin:form.elements.mqlOnWin.checked,
    thirdDays:form.elements.thirdUnit.value==='days'?Number(form.elements.third.value)||null:null,
    thirdMinutes:form.elements.thirdUnit.value==='minutes'?Number(form.elements.third.value)||null:null},
   auto:form.elements.auto.checked,always:form.elements.always.checked,entry:form.elements.entry.value,start:form.elements.start.value,end:form.elements.end.value,
   followupHours:Number(form.elements.followupHours.value),days:items(form,'[name="days"]:checked').map(field=>Number(field.value)),owner:form.elements.owner.value||null,
   knowledge:form.elements.knowledge.value,
   questions:items(questions,'[data-sdr-question]').map(row=>({
    id:$(row,'[data-key]').value,label:$(row,'[data-question]').value,required:$(row,'[data-required]').checked,
    allowed:$(row,'[data-allowed]').value.split(',').map(value=>value.trim()).filter(Boolean)
   })),
   rules:rules('[data-sdr-rules]'),trusted:rules('[data-sdr-trusted]')
  });
  form.elements.stages.value=JSON.stringify(items(stages,'[data-sdr-stage]')
   .sort((a,b)=>Number($(a,'[data-order]').value)-Number($(b,'[data-order]').value))
   .map(row=>({id:row.dataset.id,name:$(row,'[data-stage-name]').value})));
 });
}
const metaButton=document.querySelector('[data-sdr-meta]');
if(metaButton){
 const signup=metaButton.form;
 const status=signup.querySelector('[data-meta-status]');
 let code,ids,submitting=false,started=false;
 const finish=()=>{
  if(!code||!ids||submitting)return;
  submitting=true;
  signup.elements.code.value=code;
  signup.elements.phone.value=ids.phone_number_id;
  signup.elements.business.value=ids.waba_id;
  signup.requestSubmit();
 };
 window.addEventListener('message',event=>{
  if(!started||!['https://www.facebook.com','https://web.facebook.com'].includes(event.origin))return;
  let result;
  try{result=typeof event.data==='string'?JSON.parse(event.data):event.data;}catch{return;}
  if(result?.type!=='WA_EMBEDDED_SIGNUP')return;
  if(result.event==='FINISH'&&result.data?.phone_number_id&&result.data?.waba_id){ids=result.data;finish();}
  else if(['CANCEL','ERROR'].includes(result.event))status.textContent='Conexão interrompida. Tente novamente.';
 });
 const sdk=document.createElement('script');
 sdk.src='https://connect.facebook.net/pt_BR/sdk.js';
 metaButton.disabled=true;
 window.fbAsyncInit=()=>{
  window.FB.init({appId:metaButton.dataset.app,version:metaButton.dataset.version,xfbml:false});
  metaButton.disabled=false;
 };
 sdk.onerror=()=>{status.textContent='Não foi possível carregar a conexão com a Meta.';};
 document.head.append(sdk);
 metaButton.addEventListener('click',()=>{
  if(!signup.reportValidity())return;
  started=true;code=null;ids=null;submitting=false;
  status.textContent='Conclua a conexão na janela da Meta.';
  window.FB.login(response=>{
   code=response.authResponse?.code;
   if(!code){status.textContent='Autorização não concluída.';return;}
   finish();
  },{config_id:metaButton.dataset.config,response_type:'code',override_default_response_type:true,extras:{setup:{},sessionInfoVersion:'3'}});
 });
}
