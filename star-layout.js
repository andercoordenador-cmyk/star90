import sharp from 'sharp';
import {esc} from './view.js';

async function line(value,colour,size,width,space,y,serif=false){
 let input;
 for(;size>=24;size-=3){
  const text={text:'<span foreground="'+colour+'">'+esc(value)+'</span>',font:(serif?'DejaVu Serif':'DejaVu Sans Bold')+' '+size,width,rgba:true,wrap:'word',spacing:8};
  const result=await sharp({text}).png().toBuffer({resolveWithObject:true});
  if(result.info.width<=width&&result.info.height<=space){input=result.data;break}
  input=await sharp(result.data).resize(width,space,{fit:'inside'}).png().toBuffer();
 }
 return {input,left:90,top:y};
}
export async function layout(d,i,format,fg){
 const tall=format==='story',single=format==='post',h=tall?1920:1350,y=tall?258:84;
 const title=['attention','interest','desire','action'][i],gold=d.accent;
 const offset=tall?350:0;
 const variant=d.attention.length%3;
 const ornament=Array.from({length:6},(_,n)=>variant===0?
  `<circle cx="1010" cy="${h-40}" r="${205+48*n}"/>`:
  variant===1?`<rect x="${575+92*n}" y="${h-170-60*n}" width="56" height="600" rx="6"/>`:'').join('');
 const motif=Array.from({length:9},(_,n)=>`<path d="M${-120+n*74} ${h} l420 -420 144 144 520 -520" />`).join('');
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${h}">
 <defs><linearGradient id="wash" x1="0" x2="1" y1="0" y2="1"><stop stop-color="${d.base}"/><stop offset="1" stop-color="${d.base}"/></linearGradient></defs>
 <rect width="1080" height="${h}" fill="${d.base}"/><rect width="1080" height="${h}" fill="url(#wash)"/>
 <g stroke="${gold}" fill="none" stroke-width="2" opacity=".39" transform="translate(140,${variant===2?(single?220:85):-80})">${variant===2?motif:ornament}</g>
 <path d="M90 ${y+103}h900" stroke="${fg}" opacity=".35" stroke-width="2"/>
 <path d="M90 ${y+103}h${single?170:225*(i+1)}" stroke="${gold}" stroke-width="7"/>
 <path d="M90 ${1060+offset}h74" stroke="${gold}" stroke-width="6"/>
 </svg>`;
 const layers=[await line(d.brand,gold,46,610,70,y),await line(d[title],i===3||(!i&&variant===1)?gold:fg,i===0?103:83,865,single?420:690,y+(tall?278:205),i===0||i===3),
 await line(single?d.action:'@andersonmagalhaes.am  ·  0'+(i+1)+'  de  04',gold,32,850,114,1106+offset)];
 if(single)layers.push(await line(d.desire,fg,45,810,243,755));
 if(d.logo)layers.push({input:Buffer.from(d.logo,'base64'),left:750,top:y-6});
 return sharp(Buffer.from(svg)).composite(layers).png().toBuffer();
}

export async function portrait(d,i,format,fg){
 const tall=format==='story',single=format==='post',h=tall?1920:1350;
 const cut=tall?925:single?540:610, gold=d.accent;
 const person=(!i&&(single||format==='story'&&!/enquete|responda|caixa|vote|avalie/i.test(d.action)))||i===3;
 const crm=i===2&&/funil|pedido|venda|contato|cliente|reuni|carteira/i.test(d.attention)&&!d.attention.includes('canais');
 const pic=person?'anderson-magalhaes':crm?'crm-kanban-demonstracao':'star-analise';
 const src=sharp(new URL('./public/'+pic+'.webp',import.meta.url).pathname);
 const start=tall?220:58;
 const width=Math.round((cut-start)*820/865);
 const photo=person?await src.resize(width,cut-start).png().toBuffer():
  await src.resize(1080,crm?525:cut,{position:'centre'}).png().toBuffer();
 const svg=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${h}">
 <rect width="1080" height="${h}" fill="${d.base}"/>
 <circle cx="790" cy="${cut-65}" r="${tall?415:310}" fill="${gold}"/>
 <circle cx="790" cy="${cut-65}" r="${tall?442:337}" stroke="${gold}" opacity=".6" stroke-width="2" fill="none"/>
 </svg>`);
 const layers=[{input:photo,left:person?1080-width:0,top:person?start:crm?cut-525:0}];
 if(d.interest==='Exemplo A • 40 contatos, 2 vendas. Conversão de 5%.'&&d.desire==='Exemplo B • 15 contatos, 3 vendas. Conversão de 20%.'&&d.attention==='Dois canais, a mesma verba'&&(i===1||i===2)){
  const plot=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${cut}">
  <rect width="1080" height="${cut}" fill="${d.base}" opacity=".85"/>
  <g transform="translate(90 ${cut-330})" font-family="DejaVu Sans" font-weight="bold" font-size="39" fill="${fg}">
  <text y="0">CANAL A    5%</text><rect y="32" width="185" height="38" rx="6" fill="${gold}"/>
  ${i===2?`<text y="149">CANAL B    20%</text><rect y="181" width="740" height="38" rx="6" fill="${gold}"/>`:''}
  </g></svg>`);
  layers.push({input:plot,left:0,top:0});
 }
 const bar=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${h}">
 <rect y="${cut}" width="1080" height="${h-cut}" fill="${d.base}"/>
 <rect y="${cut}" width="1080" height="6" fill="${gold}" opacity=".25"/>
 <rect y="${cut}" width="${single?1080:270*(i+1)}" height="6" fill="${gold}"/>
 <rect x="65" y="${start-24}" width="283" height="88" rx="9" fill="${d.base}"/>
 </svg>`);
 layers.push({input:bar,left:0,top:0},await line(d.brand,gold,43,240,50,start));
 if(person){
  layers.push(await line('Anderson\nMagalhães',fg,tall?61:56,tall?350:430,166,start+150,true));
  if(d.logo)layers.push({input:Buffer.from(d.logo,'base64'),left:87,top:cut-110});
 }
 const key=['attention','interest','desire','action'][i];
 layers.push(await line(crm?'CRM   /   DEMONSTRAÇÃO':single?'GESTÃO COMERCIAL':('0'+(i+1)+'   /   04     •     '+['EM PAUTA','NA PRÁTICA','PONTO DE ATENÇÃO','PRÓXIMO PASSO'][i]),gold,29,860,40,cut+62));
 layers.push(await line(d[key],fg,i===0||i===3?85:62,855,single?295:tall?390:420,cut+145,i===0||i===3));
 if(single)layers.push(await line(d.desire,fg,39,845,183,cut+461));
 layers.push(await line(single?d.action:'@andersonmagalhaes.am',gold,32,840,74,tall?1530:single?1210:1250));
 return sharp(svg).composite(layers).png().toBuffer();
}
