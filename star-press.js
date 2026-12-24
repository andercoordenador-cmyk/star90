import sharp from 'sharp';
import {esc} from './view.js';

// Pauta, composição, fotografia ou destaque, quebras de linha da capa.
export const covers=[
 ['Liderança','portrait',0,'O que levar|para janeiro?'],
 ['Natal','window',3,'Obrigado por|este ano.'],
 ['Margem','full',1,'Vendeu mais.|Sobrou menos?'],
 ['Negociação','type','%','Até onde vai|o desconto?'],
 ['Conversão · exemplo','number','5%','ou 20%?'],
 ['Origem da venda','window',5,'De onde veio|o último cliente?'],
 ['Escuta','letter',0,'O que mudou|depois que você|ouviu o cliente?'],
 ['Virada do ano','type','27','Um hábito para|levar a 2027.'],
 ['Planejamento','window',3,'A primeira decisão|comercial do ano.'],
 ['Prioridades','choice','01','Atender antes|ou qualificar|melhor?'],
 ['Atendimento','full',4,'Seu cliente|ainda espera.'],
 ['Atendimento','letter',0,'“Olá, já vamos|atender.”|E depois?'],
 ['Conversa de vendas','portrait',0,'Antes do preço,|três perguntas.'],
 ['Escuta','full',5,'Como você abre|uma reunião?'],
 ['Diagnóstico','type','03','O que levar ao|diagnóstico|STAR 90.'],
 ['Indicadores','choice','03','Contatos.|Reuniões.|Pedidos.'],
 ['Funil · exemplo','number','40','contatos,|só 4 vendas.'],
 ['Diagnóstico','letter',0,'Onde a venda|costuma parar?'],
 ['Negociação','quote',0,'“Ficou caro.”|E agora?'],
 ['Objeções','choice','02','Preço|ou prazo?'],
 ['Carteira','full',7,'Já é hora de|vender de novo?'],
 ['Recompra · exemplo','number','60','dias até a|próxima compra?'],
 ['Experimento','window',6,'Confirmar na|véspera funciona?'],
 ['Reuniões','full',6,'Quem faltou|entrou na conta?'],
 ['Treino da equipe','portrait',0,'Um treino de|dez minutos.'],
 ['Treino da equipe','quote',0,'Que frase deixa|o vendedor|sem resposta?'],
 ['Carteira','full',8,'Quanto pesa|um só cliente?'],
 ['Risco · exemplo','number','45%','da receita em|três clientes?'],
 ['Método STAR 90','portrait',0,'Por onde|começar?'],
 ['Próxima conversa','window',5,'O que vale|aprofundar?']
];
const root=name=>new URL('./public/'+name,import.meta.url).pathname;
const serif=root('LiberationSerif-Italic.ttf');
const paper='#f4eee0', rust='#ac391d', navy='#092236';
async function type(text,color,px,x,y,w,h,italic=false){
 const opts={text:'<span foreground="'+color+'">'+esc(text)+'</span>',rgba:true,font:(italic?'Liberation Serif Italic ':'DejaVu Sans Bold ')+px,...(italic?{fontfile:serif}:{})};
 const {data,info}=await sharp({text:opts}).png().toBuffer({resolveWithObject:true});
 const input=info.width>w||info.height>h?await sharp(data).resize(w,h,{fit:'inside'}).png().toBuffer():data;
 return {input,left:x,top:y};
}
export async function press(d,i,format){
 const day=Number(d.template.slice(5)),[section,kind,art,caption]=covers[day-1];
 const vertical=format==='story',single=format==='post',h=vertical?1920:1350;
 const shift=vertical?245:0;
 const layers=[];
 const photo=async(n,x,y,w,height)=>layers.push({left:x,top:y,input:await sharp(root('pauta-'+n+'.webp')).resize(w,height).png().toBuffer()});
 const label=async(t,c,size,x,y,w,height,italic=false)=>layers.push(await type(t,c,size,x,y,w,height,italic));
 const shape=(s)=>layers.push({left:0,top:0,input:Buffer.from(`<svg width="1080" height="${h}" xmlns="http://www.w3.org/2000/svg">${s}</svg>`)});
 const box=(x,y,w,height,c)=>shape(`<rect x="${x}" y="${y}" width="${w}" height="${height}" fill="${c}"/>`);
 const main=d.base, gold=d.accent;
 const dark=i?i===1||i===3:['full','number','choice'].includes(kind)||day===29;
 const bg=dark?main:kind==='quote'?rust:paper;
 const ink=dark||bg===rust?paper:navy;
 const accent=dark?gold:bg===rust?paper:rust;
 const top=shift+75, bottom=vertical?1515:1230;
 const x=76;
 const wrap=async(t,c,size,y,height,ital=false)=>{
  const f={text:'<span foreground="'+c+'">'+esc(t)+'</span>',font:(ital?'Liberation Serif Italic ':'DejaVu Sans Bold ')+size,rgba:true,width:875,wrap:'word',spacing:6,...(ital?{fontfile:serif}:{})};
  layers.push({left:x,top:y,input:await sharp({text:f}).resize(875,height,{fit:'inside',withoutEnlargement:true}).png().toBuffer()});
 };
 const title=async(y,sz,space)=>{
  if(d.attention!==(kind==='number'?art+' ':'')+caption.replaceAll('|',' '))return wrap(d.attention,ink,sz,y,space);
  const lines=caption.split('|'),step=Math.min(Math.ceil(sz*1.13),Math.floor(space/lines.length));
  for(let k=0;k<lines.length;k++){
   const emph=k===lines.length-1&&lines.length>1;
   await label(lines[k],emph?accent:ink,emph?sz+22:sz,x,y+k*step,880,step-9,emph);
  }
 };
 if(i){
  const text=d[['attention','interest','desire','action'][i]];
  const chart=day===5&&i<3&&d.interest.startsWith('Exemplo A • 40 contatos, 2 vendas.')&&d.desire.startsWith('Exemplo B • 15 contatos, 3 vendas.');
  if(chart){
   for(let j=0;j<i;j++){
    const y=top+175+j*206;
    await label(j?'B    20%':'A    5%',ink,58,x,y,750,70);
    box(x,y+85,j?824:206,45,accent);
   }
   await wrap(text,ink,78,top+650,415);
  }else if(i===3){
   await label('↗',gold,175,x,top+180,270,195);
   await wrap(text,ink,131,top+462,550,true);
  }else{
   const n=[3,3,1,1,4,5,3,3,3,4,4,5,5,5,7,7,8,8,5,5,7,7,6,6,4,5,8,8,3,5][day-1];
   if(i===1)await photo(n,0,top+124,1080,387);
   else{
    await label('Na prática',accent,176,68,top+197,865,216,true);
    box(78,top+452,862,3,accent);
   }
   await wrap(text,ink,73,top+566,495);
  }
 }else if(kind==='full'){
  const edge=vertical?927:695;
  await photo(art,0,0,1080,edge);
  box(0,edge,1080,10,gold);
  await title(edge+86,111,370);
 }else if(kind==='portrait'){
  const width=single?588:728;
  const portrait=await sharp(root('anderson-magalhaes.webp')).resize(width).png().toBuffer({resolveWithObject:true});
  const foot=single?899:bottom-49;
  layers.push({input:portrait.data,top:foot-portrait.info.height,left:1080-width});
  if(single&&d.attention===caption.replaceAll('|',' ')){
   await label('O que levar',ink,80,x,top+250,436,93,true);await label('para janeiro?',ink,78,x,top+350,416,92,true);
   await wrap(d.desire,ink,46,935,215);
  }else await title(top+125,97,300);
  await label('Anderson',ink,42,76,foot-204,290,58,true);
  await label('Magalhães',ink,42,76,foot-149,290,58,true);
  box(0,foot,1080,4,accent);
 }else if(kind==='window'){
  await title(top+167,102,310);
  await photo(art,76,top+487,902,bottom-top-556);
 }else if(kind==='number'||kind==='type'){
  await label(art,accent,410,x,top+191,869,359,true);
  await title(top+(single?512:619),single?90:108,single?238:455);
 }else{
  if(kind==='choice')box(76,top+207,112,12,gold);
  await title(top+(single?170:355),single?102:132,single?390:570);
  if(kind!=='choice'&&!single)await label('Anderson Magalhães',ink,49,x,bottom-226,790,81,true);
 }
 if(!i&&kind==='full')box(49,top-30,940,111,main);
 await label(d.brand,ink,43,x,top,280,56);
 if(d.logo)layers.push({input:Buffer.from(d.logo,'base64'),left:714,top:top-20});
 else await label(section.toUpperCase(),ink,27,401,top+9,541,37);
 if(single&&kind!=='portrait')await wrap(d.desire,ink,43,930,208);
 if(single)await label(d.action,accent,34,x,bottom,860,68);
 else await label('@andersonmagalhaes.am',ink,29,x,bottom,507,48);
 if(!single)await label('0'+(i+1)+'  /  04',ink,26,769,bottom,180,45);
 return sharp({create:{width:1080,height:h,channels:3,background:bg}}).composite(layers).png().toBuffer();
}
