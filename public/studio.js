const chooser=document.querySelector('[data-studio-logo]');
if(chooser){
 const form=chooser.form,logo=form.elements.logo,remove=form.querySelector('[data-remove-logo]');
 const status=form.querySelector('[data-studio-message]'),original=logo.value;
 let seq=0;
 remove.onchange=()=>{
  seq++;
  chooser.value='';
  chooser.setCustomValidity('');
  logo.value=remove.checked?'':original;
  status.textContent=remove.checked?'Logo será removido.':'';
 };
 chooser.onchange=async()=>{
  const ticket=++seq;
  const file=chooser.files[0];
  remove.checked=false;
  logo.value=original;
  chooser.setCustomValidity('');
  status.textContent='';
  if(!file)return;
  chooser.setCustomValidity('Aguarde o processamento do logo.');
  try{
   if(!['image/png','image/jpeg'].includes(file.type)||file.size>2000000)throw Error();
   const bitmap=await createImageBitmap(file);
   if(ticket!==seq){bitmap.close();return;}
   const canvas=document.createElement('canvas');
   for(const width of [240,180,120,80]){
    const scale=Math.min(1,width/bitmap.width,width*0.4/bitmap.height);
    canvas.width=Math.max(1,Math.round(scale*bitmap.width));
    canvas.height=Math.max(1,Math.round(scale*bitmap.height));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    const value=canvas.toDataURL('image/png').split(',')[1];
    if(value.length<=30000){
     logo.value=value;
     chooser.setCustomValidity('');
     status.textContent='Logo pronto para a prévia.';
     bitmap.close();
     return;
    }
   }
   bitmap.close();
   throw Error();
  }catch{
   if(ticket!==seq)return;
   status.textContent='Use um PNG ou JPEG válido de até 2 MB.';
   chooser.setCustomValidity(status.textContent);
  }
 };
}
