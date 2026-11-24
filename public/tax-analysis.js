const taxOperation=document.querySelector('#tax-operation');
if(taxOperation){
 const form=taxOperation.form;
 const regime=form.elements.regime;
 const file=document.querySelector('#tax-file');
 const status=document.querySelector('#tax-import-status');
 const engineStatus=document.querySelector('#tax-engine-status');

 function updateEngineStatus(){
  engineStatus.hidden=regime.selectedOptions[0].dataset.configured==='true';
 }

 function replaceOperation(text){
  if(taxOperation.value.trim()&&taxOperation.value!==text&&
     !window.confirm('Substituir o conteúdo atual da operação?'))return false;
  taxOperation.value=text;
  taxOperation.focus();
  return true;
 }

 document.querySelector('#tax-example').addEventListener('click',()=>{
  const text=document.querySelector('#tax-example-json').content.textContent.trim();
  if(!replaceOperation(text))return;
  regime.value='regular';
  updateEngineStatus();
  status.textContent='Exemplo preenchido com dados simulados.';
 });

 file.addEventListener('change',async()=>{
  const selected=file.files[0];
  if(!selected)return;
  file.value='';
  if(selected.size>128000){
   status.textContent='Escolha um JSON com até 32.000 caracteres.';
   return;
  }
  try{
   const text=(await selected.text()).trim();
   const parsed=JSON.parse(text);
   if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error('Formato inválido');
   if(text.length>taxOperation.maxLength){
    status.textContent='Escolha um JSON com até 32.000 caracteres.';
    return;
   }
   if(replaceOperation(text))status.textContent='Arquivo carregado. Confira o regime antes de calcular.';
  }catch{
   status.textContent='O arquivo deve conter um objeto JSON válido.';
  }
 });

 regime.addEventListener('change',updateEngineStatus);
 updateEngineStatus();
 document.querySelector('#tax-import').hidden=false;
}
