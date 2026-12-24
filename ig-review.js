import {authorized,ensure} from './ig-account.js';
import {pilot,unified,readUrls} from './ig-pilot.js';
import {esc} from './view.js';

export async function review(scope,revision){
 ensure(unified()&&scope[0]==='am-consultoria'&&scope[1]==='star90');
 const a=authorized(scope,'instagram_basic',revision);
 ensure(a.account===pilot.account&&a.username.toLowerCase()===pilot.username);
 async function read(url){
  const r=await fetch(url,{headers:{Authorization:'Bearer '+a.token},signal:AbortSignal.timeout(15000),redirect:'error'});
  const data=await r.json();
  ensure(r.ok&&data&&!data.error);
  return data;
 }
 const [profile,feed]=await Promise.all([read(readUrls.profile).catch(()=>null),read(readUrls.media).catch(()=>read(readUrls.simple))]);
 ensure(Array.isArray(feed.data)&&(!profile||String(profile.id)===a.account));
 ensure(authorized(scope,'instagram_basic',a.revision).account===a.account);
 return renderReview(profile,feed.data.slice(0,25));
}

export function renderReview(profile,posts){
 const formats=new Map(), dates=[];
 let mentions=0,questions=0;
 const items=posts.map(post=>{
  const format=post.media_product_type==='REELS'?'Reel':({CAROUSEL_ALBUM:'Carrossel',VIDEO:'Vídeo',IMAGE:'Imagem'})[post.media_type]||'Outro';
  formats.set(format,(formats.get(format)||0)+1);
  const caption=String(post.caption||'');
  if(/\bstar\s*90\b/i.test(caption))mentions++;
  if(caption.includes('?'))questions++;
  const time=Date.parse(post.timestamp);
  if(Number.isFinite(time))dates.push(time);
  const date=Number.isFinite(time)?new Date(time).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Sem data';
  const link=/^https:\/\/www\.instagram\.com\/(p|reel|tv)\/[\w-]+\/?$/.test(post.permalink)?'<a href="'+esc(post.permalink)+'" rel="noreferrer">Abrir publicação</a>':'';
  return `<article><strong>${date} · ${esc(format)}</strong><p>${esc(caption||'Sem legenda')}</p>${link}</article>`;
 });
 const gap=dates.length>1?((Math.max(...dates)-Math.min(...dates))/86400000/(dates.length-1)).toLocaleString('pt-BR',{maximumFractionDigits:1}):null;
 return `<section class="admin-content"><div class="wrap agency-center mk"><a href="?workspace=am-consultoria&amp;company=star90">← Instagram</a>
 <h1>Diagnóstico editorial · STAR 90</h1><div id="ig-review">
 <h2>@${pilot.username}</h2><p>${esc(profile?.biography||'Bio indisponível')}</p>
 <p>${posts.length} publicações na amostra · ${esc([...formats].map(([k,v])=>k+' '+v).join(' · '))}</p>
 ${gap?'<p>Intervalo médio entre publicações de '+gap+' dias.</p>':''}
 ${posts.length?`<p>Menções ao STAR 90 em ${mentions} de ${posts.length} legendas. Legendas com perguntas · ${questions}.</p>
 <p>${mentions<posts.length/2?'Teste uma série que apresente o STAR 90 pelo problema que resolve.':'Teste um exemplo prático de cada etapa do STAR 90.'} Termine com uma pergunta sobre o funil de vendas.</p>`:'<p>A Meta não retornou publicações.</p>'}
 <p>Leitura de legendas e formatos. Alcance e conversões não foram consultados.</p>
 ${items.join('')}</div></div></section>`;
}
