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
 canvas.height=675+(rows.length?110+rows.length*50:0);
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
 text('Desempenho comercial',56,76,44,850,'#fff',700);
 text(report.company+' · '+report.period+(report.isTest?' · Modo de teste':''),56,123,23,850,'#d4d4d4');
 text(report.status,56,213,50,550,'#fff',700);
 ctx.fillStyle='#525252';
 ctx.fillRect(56,237,560,11);
 ctx.fillStyle=report.color;
 ctx.fillRect(56,237,560*Math.min(100,report.percent)/100,11);
 text(report.sold+' vendidos de '+report.goal,56,285,24,560);
 text(report.remainingLabel+' '+report.pending,668,195,29,475,'#fff',700);
 text(report.daily==='—'?'Sem ritmo diário':report.daily+' por dia útil',668,235,25,475);
 text(report.days+' dias úteis restantes',668,267,21,475,'#d4d4d4');
 if(report.plan.provisional)text('Saldo e ritmo diário provisórios',668,296,19,475,'#d4d4d4');

 ctx.fillStyle='#262626';
 ctx.fillRect(56,322,1088,95);
 report.metrics.forEach(([label,value],index)=>{
  const x=76+index*270;
  text(value,x,365,34,225,'#fff',700);
  text(label,x,393,20,225,'#d4d4d4');
 });

 ctx.fillStyle='#262626';
 ctx.fillRect(56,445,505,183);
 ctx.fillStyle=report.color;
 ctx.beginPath();
 ctx.arc(82,478,5,0,Math.PI*2);
 ctx.fill();
 text('Decisão da diretoria',98,485,25,440,'#fff',700);
 text(report.plan.decision.title,76,525,22,465,'#fff',700);
 text(report.plan.decision.detail,76,557,19,465,'#d4d4d4');
 if(report.plan.decision.note)text(report.plan.decision.note,76,587,19,465,'#d4d4d4');
 text('Plano de ação',594,480,27,550,'#fff',700);
 report.plan.actions.forEach(([when,owner,action],index)=>{
  const y=506+index*49;
  ctx.fillStyle='#434343';
  ctx.fillRect(594,y-11,550,1);
  text(when+' · '+owner,594,y+8,17,550,'#d4d4d4',700);
  text(action,594,y+30,19,550);
 });
 if(rows.length){
  text('Metas por vendedor',56,703,30,1088,'#fff',700);
  const starts=[56,354,552,750,948];
  ['Vendedor','Meta','Vendido','Falta','Por dia útil'].forEach((label,index)=>text(label,starts[index],743,22,190,'#fff',700));
  rows.forEach((row,index)=>{
   const y=787+index*50;
   ctx.fillStyle='#373737';
   ctx.fillRect(56,y-32,1088,1);
   row.forEach((value,col)=>text(value,starts[col],y,22,col===0?280:190));
  });
 }
 return new Promise((resolve,reject)=>canvas.toBlob(image=>image?resolve(image):reject(new Error()),'image/png'));
}
