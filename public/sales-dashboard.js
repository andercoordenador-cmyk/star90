const sellers=document.querySelector('[data-sales-sellers]');
const sellerTemplate=document.querySelector('[data-seller-template]');
const sumGoals=document.querySelector('[name="sumGoals"]');
const goal=document.querySelector('.sales-entry [name="goal"]');

document.querySelector('[data-add-seller]')?.addEventListener('click',()=>{
 if(sellers.children.length>=40)return;
 sellers.append(sellerTemplate.content.cloneNode(true));
 sellers.lastElementChild.querySelector('input').focus();
});
sellers?.addEventListener('click',event=>{
 const remove=event.target.closest('[data-remove-seller]');
 if(remove)remove.closest('.sales-seller').remove();
});
sumGoals?.addEventListener('change',()=>{
 goal.required=!sumGoals.checked;
});

const logoInput=document.querySelector('[data-sales-logo]');
logoInput?.addEventListener('change',async()=>{
 const form=logoInput.form;
 const logo=form.elements.logo;
 const status=form.querySelector('[data-sales-logo-status]');
 const save=form.querySelector('button');
 const file=logoInput.files[0];
 logo.value='';
 status.textContent='';
 if(!file)return;
 save.disabled=true;
 let bitmap;
 try{
  if(file.size>8*1024*1024||!['image/png','image/jpeg'].includes(file.type))throw new Error();
  bitmap=await createImageBitmap(file);
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,360/bitmap.width,160/bitmap.height);
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));
  canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const context=canvas.getContext('2d');
  context.drawImage(bitmap,0,0,canvas.width,canvas.height);
  let source=canvas.toDataURL('image/png');
  if(source.length>27000){
   context.globalCompositeOperation='destination-over';
   context.fillStyle='#fff';
   context.fillRect(0,0,canvas.width,canvas.height);
   source=canvas.toDataURL('image/jpeg',.7);
  }
  if(source.length>27000)throw new Error();
  logo.value=source;
  status.textContent='Logo pronto para salvar.';
 }catch{
  logoInput.value='';
  status.textContent='Selecione uma imagem PNG ou JPEG válida de até 8 MB.';
 }finally{
  bitmap?.close();
  save.disabled=false;
 }
});

const reportElement=document.querySelector('[data-sales-report]');
if(reportElement){
 const report=JSON.parse(reportElement.dataset.salesReport);
 for(const button of document.querySelectorAll('[data-sales-download]')){
  button.addEventListener('click',async()=>{
   const status=document.querySelector('[data-sales-download-status]');
   button.disabled=true;
   try{
    const image=await renderReport(report,button.dataset.salesDownload==='sellers');
    const url=URL.createObjectURL(image);
    const link=document.createElement('a');
    link.href=url;
    link.download=report.isTest?'dashboard-comercial-teste.png':'dashboard-comercial.png';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    status.textContent='Imagem gerada.';
   }catch{
    status.textContent='Não foi possível gerar a imagem. Tente novamente.';
   }finally{
    button.disabled=false;
   }
  });
 }
}

async function renderReport(report,withSellers){
 const canvas=document.createElement('canvas');
 const rows=withSellers?report.sellers:[];
 canvas.width=1200;
 canvas.height=630+(rows.length?95+rows.length*50:0);
 const ctx=canvas.getContext('2d');
 ctx.fillStyle='#191919';
 ctx.fillRect(0,0,canvas.width,canvas.height);
 const text=(value,x,y,size=24,max=1088,color='#fff',weight=400)=>{
  ctx.font=weight+' '+size+'px system-ui, sans-serif';
  ctx.fillStyle=color;
  const original=String(value);
  let label=original;
  while(label.length>1&&ctx.measureText(label).width>max)label=label.slice(0,-2)+'…';
  ctx.fillText(label,x,y);
 };
 if(report.logo){
  const logo=new Image();
  logo.src=report.logo;
  try{
   await logo.decode();
   const scale=Math.min(200/logo.width,90/logo.height);
   ctx.fillStyle='#fff';
   ctx.fillRect(936,40,208,98);
   ctx.drawImage(logo,940,44,logo.width*scale,logo.height*scale);
  }catch{
   // The company name still identifies the image if its logo cannot load.
  }
 }
 text('Dashboard comercial',56,76,44,850,'#fff',700);
 text(report.company,56,119,30,850);
 text(report.period+(report.isTest?' · Modo de teste':''),56,155,23);
 ctx.fillStyle='#282828';
 ctx.fillRect(56,185,1088,252);
 text('Meta da equipe',80,233,28,650,'#fff',700);
 text(report.sold+' de '+report.goal,80,290,41,800,'#fff',700);
 text(report.status,80,330,25);
 ctx.fillStyle='#525252';
 ctx.fillRect(80,354,1040,15);
 ctx.fillStyle=report.color;
 ctx.fillRect(80,354,1040*Math.min(100,report.percent)/100,15);
 text(report.remainingLabel+' '+report.pending,80,411,24,354);
 text(report.days+' dias úteis restantes',455,411,24,340);
 text(report.daily==='—'?'Sem ritmo diário':report.daily+' por dia útil',800,411,24,320);
 report.metrics.forEach(([label,value],index)=>{
  const x=56+index*274;
  ctx.fillStyle='#282828';
  ctx.fillRect(x,465,256,105);
  ctx.fillStyle=report.color;
  ctx.fillRect(x,465,256,4);
  text(value,x+16,515,36,224,'#fff',700);
  text(label,x+16,552,22,224);
 });
 if(rows.length){
  text('Metas por vendedor',56,637,30,1088,'#fff',700);
  const starts=[56,354,552,750,948];
  ['Vendedor','Meta','Vendido','Falta','Por dia útil'].forEach((label,index)=>text(label,starts[index],677,22,190,'#fff',700));
  rows.forEach((row,index)=>{
   const y=721+index*50;
   ctx.fillStyle='#373737';
   ctx.fillRect(56,y-32,1088,1);
   row.forEach((value,col)=>text(value,starts[col],y,22,col===0?280:190));
  });
 }
 return new Promise((resolve,reject)=>canvas.toBlob(image=>image?resolve(image):reject(new Error()),'image/png'));
}
