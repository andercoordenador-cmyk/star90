import sax from 'sax';

export const sources={trends:'Google Trends Brasil',news:'Agência Brasil',youtube:'YouTube'};
const feeds={
 trends:'https://trends.google.com/trending/rss?geo=BR',
 news:'https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml'
};
export const dayMs=86400000;
export async function readResponse(response){
 if(!response.ok||!response.body)throw Error('Fonte indisponível');
 const chunks=[];
 let size=0;
 for await(const chunk of response.body){
  size+=chunk.length;
  if(size>1000000)throw Error('Resposta excessiva');
  chunks.push(chunk);
 }
 return Buffer.concat(chunks).toString('utf8');
}
export function parseFeed(source,xml){
 const parser=sax.parser(true,{strictEntities:true});
 const items=[],stack=[];
 let item;
 parser.ondoctype=()=>{throw Error('DTD inválido')};
 parser.onopentag=({name})=>{
  if(stack.length>=32)throw Error('XML inválido');
  stack.push(name);
  if(name==='item')item={title:'',link:'',pubDate:''};
 };
 parser.ontext=parser.oncdata=value=>{
  const key=stack.at(-1);
  if(item&&stack.at(-2)==='item'&&Object.hasOwn(item,key))item[key]+=value;
 };
 parser.onclosetag=name=>{
  stack.pop();
  if(name!=='item'||!item)return;
  const title=item.title.trim().slice(0,240);
  const published=Date.parse(item.pubDate);
  let link;
  if(source==='trends')link='https://trends.google.com/trends/explore?geo=BR&q='+encodeURIComponent(title);
  else if(URL.canParse(item.link)){
   const url=new URL(item.link);
   if(url.origin==='https://agenciabrasil.ebc.com.br'&&!url.username&&!url.password)link=url.href;
  }
  if(title&&link&&Number.isFinite(published))items.push({source,title,link,published});
  item=null;
 };
 parser.write(xml).close();
 if(!items.length&&!/<channel[ >]/.test(xml))throw Error('Formato inválido');
 return items;
}
export async function collect(source,query,now){
 const options={redirect:'error',signal:AbortSignal.timeout(12000)};
 if(Object.hasOwn(feeds,source))return parseFeed(source,await readResponse(await fetch(feeds[source],options)));
 if(source!=='youtube'||!process.env.YOUTUBE_API_KEY?.trim())throw Error('Fonte não configurada');
 const params=new URLSearchParams({part:'snippet',q:query,type:'video',regionCode:'BR',relevanceLanguage:'pt',
  order:'date',maxResults:'20',publishedAfter:new Date(now-7*dayMs).toISOString()});
 const data=JSON.parse(await readResponse(await fetch('https://www.googleapis.com/youtube/v3/search?'+params,
  {...options,headers:{'X-Goog-Api-Key':process.env.YOUTUBE_API_KEY.trim()}})));
 return data.items.filter(i=>/^[\w-]{11}$/.test(i.id?.videoId)).map(i=>({source,title:i.snippet.title.slice(0,240),
  link:'https://www.youtube.com/watch?v='+i.id.videoId,published:Date.parse(i.snippet.publishedAt)}));
}

const words=s=>new Set(String(s).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
 .match(/[a-z0-9]{3,}/g)?.filter(w=>!['para','que','com','uma','dos','das','por','sem','mais','como','nos','nas','sua','seu','sobre','sao','aos','pelo','pela'].includes(w)));
export function rank(items,profile,query,now){
 const groups=[words(query+' '+profile.segment+' '+profile.competitors),
  words(profile.offerings+' '+profile.goals+' '+profile.pains),
  words(profile.audience+' '+profile.position+' '+profile.memory)];
 const results=new Map();
 for(const item of items){
  const age=(now-item.published)/dayMs;
  if(!(age>=0&&age<7))continue;
  const tokens=words(item.title);
  const matches=groups.map(group=>[...tokens].filter(t=>group.has(t)));
  const evidence=[...new Set(matches.flat())];
  if(!evidence.length)continue;
  const [relevance,sales,fit]=matches.map(m=>Math.min(5,m.length*2));
  const freshness=age<1?5:age<2?4:age<3?3:age<5?2:1;
  const score=relevance+sales+fit+freshness;
  const key=item.link;
  if(!results.has(key)||results.get(key).published<item.published)
   results.set(key,{...item,matches,score,grades:[relevance,freshness,sales,fit]});
 }
 return [...results.values()].sort((a,b)=>b.score-a.score||b.published-a.published).slice(0,10);
}

// Compare only the same daily sample design. These counts measure title mentions.
export function mentions(items,query,now){
 const targets=words(query);
 const totals=new Map();
 const visited=new Set();
 for(const {title,link,published} of items){
  if(visited.has(link)||!(published<=now&&published>now-7*dayMs))continue;
  visited.add(link);
  const tags=title.match(/#[\p{L}\p{N}_]{2,60}/gu)||[];
  const terms=new Set([...words(title)].filter(t=>targets.has(t)));
  for(const tag of tags)terms.add(tag.toLowerCase());
  for(const term of terms)totals.set(term,(totals.get(term)||0)+1);
 }
 return {size:visited.size,counts:[...totals].sort((a,b)=>b[1]-a[1]).slice(0,50)};
}
export function compareSamples(previous,current){
 if(!previous||previous.query!==current.query||previous.zone!==current.zone||
  !previous.sample||!current.sample||Math.min(previous.sample.size,current.sample.size)<5)return [];
 const keys=obj=>Object.keys(obj.counts).sort().join(',');
 if(keys(previous)!==keys(current)||[previous,current].some(r=>Object.values(r.counts).some(n=>!n)))return [];
 const prior=new Map(previous.sample.counts);
 return current.sample.counts.filter(([term])=>prior.has(term)).map(([term,count])=>({
  term,count,total:current.sample.size,before:prior.get(term),base:previous.sample.size
 })).slice(0,8);
}
