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
