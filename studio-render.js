import {press} from "./star-press.js";
import {layout,portrait} from "./star-layout.js";
import sharp from 'sharp';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {zipSync,strToU8} from 'fflate';
import {esc} from './view.js';

const exec=promisify(execFile);
export const keys=['attention','interest','desire','action'];
export function ink(hex){
 const [r,g,b]=hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
 return r*.2126+g*.7152+b*.0722>.179?'#000000':'#ffffff';
}
export async function normalizeLogo(value){
 if(!value)return '';
 const bytes=Buffer.from(value,'base64');
 if(bytes.length>24000||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('Logo inválido');
 return (await sharp(bytes,{limitInputPixels:500000}).resize(240,100,{fit:'inside',withoutEnlargement:true}).png().toBuffer()).toString('base64');
}
async function textLayer(value,color,size,width,height,left,top){
 const markup=`<span foreground="${color}">${esc(value).replaceAll('&#39;','&apos;')}</span>`;
 const text={text:markup,font:'DejaVu Sans Bold '+size,rgba:true,width,wrap:'word-char',spacing:6};
 const {data,info}=await sharp({text}).png().toBuffer({resolveWithObject:true});
 const input=info.height>height||info.width>width?await sharp(data).resize(width,height,{fit:'inside'}).png().toBuffer():data;
 if(width===465){
  const measure=await sharp(input).metadata();
  left+=Math.round((465-measure.width)/2);
  top+=Math.round((42-measure.height)/2);
 }
 return {input,left,top};
}
export async function frame(d,index,format){
 if(d.template?.startsWith("press"))return press(d,index,format);
 if(d.template==="portrait30")return portrait(d,index,format,ink(d.base));
 if(d.template==="star30")return layout(d,index,format,ink(d.base));
 const vertical=format==='story',single=format==='post';
 const h=vertical?1920:1350, y=vertical?280:96;
 const bg=index===3?d.accent:d.base,accent=index===3?d.base:d.accent,fg=ink(bg);
 const pattern=Array.from({length:9},(_,i)=>`<circle cx="980" cy="${h-145}" r="${180+i*42}" stroke="${accent}" stroke-width="18" fill="none"/>`).join('');
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${h}">
 <rect width="1080" height="100%" fill="${bg}"/>
 <g opacity=".54">${pattern}</g>
 <defs><linearGradient id="fade" x2="0" y2="1"><stop offset="0%" stop-color="${bg}"/><stop offset="100%" stop-color="${bg}" stop-opacity="0"/></linearGradient></defs>
 <rect width="1080" height="${h-310}" fill="${bg}"/>
 <rect y="${h-310}" width="1080" height="185" fill="url(#fade)"/>
 <rect x="90" y="${y+160}" width="900" height="3" fill="${fg}" opacity=".25"/>
 <rect x="90" y="${y+152}" width="${single?900:225*(index+1)}" height="18" fill="${accent}"/>
 <rect x="64" y="${h-(vertical?500:220)}" width="560" height="120" rx="60" fill="${fg}"/>
 </svg>`;
 const layers=[
  await textLayer(d.brand,fg,42,620,104,90,y),
  await textLayer(d[keys[index]],fg,92,895,vertical?740:single?480:680,90,y+238),
  await textLayer(single?d.action:`0${index+1}   /   04`,bg,38,465,70,112,h-(vertical?461:181))
 ];
 if(d.logo)layers.push({input:Buffer.from(d.logo,'base64'),left:755,top:y});
 if(single)layers.push(await textLayer(d.desire,fg,46,830,190,90,850));
 return sharp(Buffer.from(svg)).composite(layers).png().toBuffer();
}
export function copy(d){
 const caption=keys.map(k=>d[k]).join('\n\n')+(d.link?'\n\n'+d.link:'');
 const script=keys.map((k,i)=>`${i*5}–${(i+1)*5}s | ${d[k]}`).join('\n');
 return {caption,script};
}
export function landing(d){
 const logo=d.logo?`<img alt="" src="data:image/png;base64,${d.logo}">`:'';
 const cta=d.link?`<a href="${esc(d.link)}" rel="noreferrer">${esc(d.action)}</a>`:`<strong>${esc(d.action)}</strong>`;
 return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'">
 <title>${esc(d.brand)}</title><style>body{margin:0;background:${d.base};color:${ink(d.base)};font:1.2rem/1.5 system-ui;overflow-wrap:anywhere}main{max-width:54rem;margin:auto;padding:8vw 6vw}img{display:block;max-width:100%;margin-bottom:1rem}h1{font-size:clamp(2rem,6vw,5rem);line-height:1.05;letter-spacing:-.04em}a,strong{display:inline-block;background:${d.accent};color:${ink(d.accent)};padding:1rem 2rem;border-radius:2rem;text-decoration:none;margin-top:1rem}</style>
 <main>${logo}${esc(d.brand)}<h1>${esc(d.attention)}</h1><p>${esc(d.interest)}</p><p>${esc(d.desire)}</p>${cta}</main></html>`;
}
export async function bundle(d){
 const {caption,script}=copy(d);
 const files={'legenda.txt':strToU8(caption),'roteiro.txt':strToU8(script),'index.html':strToU8(landing(d)),'post.png':await frame(d,0,'post')};
 for(let i=0;i<4;i++){
  files[`carrossel/0${i+1}.png`]=await frame(d,i,'slide');
  files[`stories/0${i+1}.png`]=await frame(d,i,'story');
 }
 return Buffer.from(zipSync(files,{level:0}));
}
export async function reel(d){
 const dir=await mkdtemp(join(tmpdir(),'star90-reel-'));
 try{
  for(let i=0;i<4;i++)await writeFile(join(dir,i+'.png'),await frame(d,i,'story'));
  await exec('ffmpeg',['-nostdin','-v','error','-threads','1','-framerate','1/5','-i','%d.png',
   '-vf',"fps=24,zoompan=z='1+0.025*mod(on,120)/120':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s=1080x1920:fps=24,format=yuv420p",
   '-t','20','-an','-c:v','libx264','-preset','veryfast','-crf','21','-maxrate','20M','-bufsize','20M','-bf','0','-use_editlist','0','-threads','2','-movflags','+faststart','reel.mp4'],
   {cwd:dir,timeout:90000,killSignal:'SIGKILL',env:{PATH:process.env.PATH}});
  return await readFile(join(dir,'reel.mp4'));
 }finally{await rm(dir,{recursive:true,force:true});}
}
