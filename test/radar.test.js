import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mentions,compareSamples,collect,parseFeed,rank,readResponse,dayMs} from '../radar-sources.js';
process.env.DATABASE_PATH=':memory:';
delete process.env.TURSO_DATABASE_URL;
delete process.env.REQUIRE_TURSO;
const {get,run}=await import('../db.js');
const {configure,scan,localDay}=await import('../radar.js');
const {save,fields}=await import('../marketing.js');
const {radarView}=await import('../radar-view.js');
const now=Date.UTC(2026,9,2,2);
const feed=`<rss><channel><item><title><![CDATA[Café <b>novo</b>]]></title><link>https://agenciabrasil.ebc.com.br/a</link><pubDate>${new Date(now-1000).toUTCString()}</pubDate></item></channel></rss>`;
const email='gestor@example.test',a=['w','a',email],b=['w','b',email];
const grants=JSON.stringify([{workspace:'w',company:'a',email}]);
process.env.MARKETING_ACCESS=grants;
run("INSERT INTO users(email,password) VALUES (?,'x')",email);
run("INSERT INTO crm_workspaces(id,name) VALUES ('w','Workspace')");
run("INSERT INTO crm_memberships(workspace_id,user_email,role) VALUES ('w',?,'admin')",email);
for(const id of ['a','b'])run("INSERT INTO crm_companies(workspace_id,id,name) VALUES ('w',?,?)",id,id);
const profile={...Object.fromEntries(Object.keys(fields).map(k=>[k,'privado'])),team:['copy'],offerings:'café'};
save(a,0,profile);
const cfg={sources:['news'],query:'café'};
const result=()=>get('SELECT * FROM radar_runs ORDER BY day DESC LIMIT 1');
test('RSS recusa DTD, URL inesperada e corpo excessivo',async()=>{
 assert.throws(()=>parseFeed('news','<!DOCTYPE rss>'+feed));
 assert.equal(parseFeed('news',feed.replace('ebc.com.br','example.org')).length,0);
 await assert.rejects(readResponse(new Response(new Uint8Array(1000001))));
});
test('ranking explica a nota, deduplica e descarta sinais antigos, futuros ou alheios',()=>{
 const [item]=parseFeed('news',feed);
 const rows=rank([item,item,{...item,link:'old',published:now-7*dayMs},{...item,link:'future',published:now+1}],profile,'cafe',now);
 assert.equal(rows.length,1);
 assert.deepEqual(rows[0].grades,[2,5,2,0]);
 assert.equal(rank([item],{...profile,offerings:'carros'},'vendas',now).length,0);
});
test('dia local, acesso por empresa, concorrência e escape de HTML',async t=>{
 const mock=t.mock.method(globalThis,'fetch',async()=>new Response(feed));
 assert.equal(localDay(now,'America/Sao_Paulo'),'2026-10-01');
 assert.equal(configure(b,cfg),false);
 assert.equal(configure(a,{...cfg,sources:'url'}),false);
 assert.equal(configure(a,cfg),true);
 await Promise.all([scan(a,now),scan(a,now),scan(b,now)]);
 assert.equal(mock.mock.callCount(),1);
 assert.equal(result().status,'done');
 const html=radarView(a,1,s=>s,'/').html;
 assert.match(html,/&lt;b&gt;/);
 assert.doesNotMatch(radarView(b,1,s=>s,'/').html,/novo/);
});
test('revogação, pausa e falha total com nova tentativa limitada',async t=>{
 const mock=t.mock.method(globalThis,'fetch',async()=>new Response('',{status:503}));
 configure(a,{action:'pauseRadar'});
 await scan(a,now+dayMs);
 configure(a,cfg);
 process.env.MARKETING_ACCESS='[]';
 await scan(a,now+dayMs);
 process.env.MARKETING_ACCESS=grants;
 assert.equal(mock.mock.callCount(),0);
 for(let i=0;i<6;i++)await scan(a,now+dayMs-7200000+i*960000);
 assert.equal(mock.mock.callCount(),3);
 assert.equal(result().status,'error');
});
test('falha parcial preserva sinais e envia à IA apenas títulos e consulta',async t=>{
 process.env.AGENCY_GROQ_API_KEY='teste';
 const payloads=[];
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  if(url.includes('trends.google'))return new Response('',{status:503});
  if(url.includes('groq.com')){
   payloads.push(JSON.parse(JSON.parse(opts.body).messages[1].content));
   return Response.json({choices:[{message:{content:JSON.stringify({ideas:['Pauta original']})}}]});
  }
  return new Response(feed);
 });
 configure(a,{...cfg,sources:['news','trends'],ai:'yes'});
 assert.equal(await scan(a,now+2*dayMs),'partial');
 assert.deepEqual(Object.keys(payloads[0]),['query','titles']);
 assert.equal(JSON.parse(result().report).items[0].idea,'Pauta original');
});
test('YouTube usa endpoint oficial, chave fora da URL e identificador válido',async t=>{
 process.env.YOUTUBE_API_KEY='fixture';
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  assert.equal(new URL(url).hostname,'www.googleapis.com');
  assert.equal(opts.headers['X-Goog-Api-Key'],'fixture');
  assert.ok(!url.includes('fixture'));
  return Response.json({items:[{id:{videoId:'abcdefghijk'},snippet:{title:'Café',publishedAt:new Date(now).toISOString()}}]});
 });
 assert.equal((await collect('youtube','café',now))[0].link,'https://www.youtube.com/watch?v=abcdefghijk');
});
test('pausa durante coleta descarta dados e impede chamada de IA',async t=>{
 const mock=t.mock.method(globalThis,'fetch',async()=>{
  configure(a,{action:'pauseRadar'});
  return new Response(feed);
 });
 configure(a,{...cfg,ai:'yes'});
 assert.equal(await scan(a,now+3*dayMs),'cancelled');
 assert.equal(mock.mock.callCount(),1);
 assert.equal(result().report,null);
});
test('compara termos e hashtags apenas com amostras compatíveis',()=>{
 const sample=n=>mentions(Array.from({length:8},(_,link)=>({link,title:link<n?'Café #Vendas':'Outros',published:now})),'cafe',now);
 const prev={sample:sample(2),counts:{news:8},query:'cafe'};
 const today={...prev,sample:sample(4)};
 assert.deepEqual(compareSamples(prev,today).map(m=>[m.term,m.before,m.count]),[['cafe',2,4],['#vendas',2,4]]);
 assert.deepEqual(compareSamples(prev,{...today,query:'novo'}),[]);
 assert.deepEqual(compareSamples(prev,{...today,counts:{news:null}}),[]);
});
