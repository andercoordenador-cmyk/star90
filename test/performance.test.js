import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {randomBytes,randomUUID} from 'node:crypto';
const email='owner@example.test';
Object.assign(process.env,{DATABASE_PATH:':memory:',TURSO_DATABASE_URL:'',REQUIRE_TURSO:'0',
 APP_URL:'https://star.example.test',META_INSTAGRAM_APP_ID:'1234',META_INSTAGRAM_APP_SECRET:'fixture',
 SDR_TOKEN_KEY:randomBytes(32).toString('hex'),MARKETING_INSIGHTS:'1',MARKETING_PAUSED:'0',AGENCY_GROQ_API_KEY:'fixture'});
const {get,run}=await import('../db.js');
const {seal}=await import('../crm-sdr-meta.js');
const {save,fields,generate}=await import('../marketing.js');
const {savePiece,reviewPiece}=await import('../studio.js');
const {enableInsights,measure,tickPerformance,addWindows}=await import('../performance-insights.js');
const {reviewGroups,history,submit,commercial,compare,evaluate,sampleSize,publications,windows}=await import('../performance-model.js');
const {marketingRoutes}=await import('../marketing-routes.js');
const {form}=await import('../view.js');
const {pause}=await import('../editorial.js');
const start=Date.UTC(2026,5,5,12),hour=3600000;
run("INSERT INTO users(email,password) VALUES (?,'x')",email);
run("INSERT INTO crm_workspaces(id,name) VALUES ('w','Workspace')");
run("INSERT INTO crm_memberships(workspace_id,user_email,role) VALUES ('w',?,'owner')",email);
let n=0;
async function setup(t){
 t.mock.timers.enable({apis:['Date'],now:start});
 const c=String(++n),scope=['w',c,email],id=randomUUID();
 process.env.MARKETING_ACCESS=JSON.stringify([{workspace:'w',company:c,email}]);
 run("INSERT INTO crm_companies(workspace_id,id,name) VALUES ('w',?,?)",c,c);
 save(scope,0,{...Object.fromEntries(Object.keys(fields).map(k=>[k,'Teste'])),team:['copy']});
 const piece=await savePiece(scope,{brand:'Horizonte',version:1,campaign:'Educativa',rights:'yes',base:'#102030',accent:'#ffcc00',
 attention:'Teste <script>',interest:'Interesse',desire:'Desejo',action:'Visite',link:''});
 reviewPiece(scope,piece,'approved');
 const credential=seal('fixture',JSON.stringify(['w','marketing-ig',c,c]));
 run("INSERT INTO ig_accounts VALUES('w',?,?,'nome','BUSINESS','instagram_business_manage_insights',?,?,?,'r')",c,c,credential,start,start+60*24*hour);
 run(`INSERT INTO ig_posts(workspace_id,company_id,id,piece,account,format,actor,created,status,ai,published,media)
  VALUES('w',?,?,?,?,'post',?,?,'published',1,?,'123')`,c,id,piece,c,email,start,start);
 addWindows(scope,id,start);
 enableInsights(scope,true);
 t.after(()=>run('UPDATE performance_settings SET enabled=0 WHERE company_id=?',c));
 return {scope,id,at:h=>t.mock.timers.setTime(start+hour*h),row:h=>get('SELECT * FROM performance_windows WHERE post=? AND hours=?',id,h)};
}
function provider(t,fn){
 return t.mock.method(globalThis,'fetch',async url=>{
  const name=new URL(url).searchParams.get('metric');
  const value=fn(name);
  return Response.json({data:value===undefined?[]:[{name,period:'lifetime',values:[{value}]}]});
 });
}
test('quatro janelas únicas, leitura manual independente, zeros preservados e lacunas explícitas',async t=>{
 const {scope,id,row,at}=await setup(t);
 const mock=provider(t,k=>({reach:100,total_interactions:0,views:201})[k]);
 at(23);await tickPerformance();assert.equal(mock.mock.callCount(),0);
 for(const h of [24,72,168,720]){
  at(h);await Promise.all([tickPerformance(),tickPerformance()]);
  assert.equal(row(h).state,'partial');
  assert.deepEqual(JSON.parse(row(h).metrics),{views:201,reach:100,total_interactions:0});
 }
 const before=row(24).measured;
 await measure(scope,id);
 assert.equal(row(24).measured,before);
 assert.equal(get('SELECT count(*) n FROM performance_readings WHERE post=?',id).n,5);
 assert.ok(!mock.mock.calls.some(c=>c.arguments[0].includes('viewers')));
 assert.equal(compare(publications(scope),windows(scope),24,'cta','UTC')[0].median,0);
});
test('não reconstrói o passado e respeita suspensão e consentimento',async t=>{
 const {scope,row,at}=await setup(t);
 const mock=provider(t,()=>5);
 pause(scope,true);at(24);await tickPerformance();assert.equal(mock.mock.callCount(),0);
 pause(scope,false);at(27);await tickPerformance();assert.equal(row(24).state,'missed');
 enableInsights(scope,false);at(72);await tickPerformance();assert.equal(mock.mock.callCount(),0);
 enableInsights(scope,true);await tickPerformance();assert.equal(row(72).state,'complete');
});
test('limite de três tentativas em falha total sem inventar medições',async t=>{
 const {row,at}=await setup(t);
 provider(t,()=>undefined);
 for(const h of [24,24.01,24.3,24.6,24.9]){at(h);await tickPerformance();}
 assert.equal(row(24).attempts,3);
 assert.equal(row(24).state,'unavailable');
 assert.equal(row(24).metrics,null);
});
test('revogação no meio da coleta interrompe as consultas seguintes',async t=>{
 const {scope,row,at}=await setup(t);
 const mock=provider(t,()=>{enableInsights(scope,false);return 5;});
 at(24);await tickPerformance();
 assert.equal(mock.mock.callCount(),1);
 assert.equal(row(24).metrics,null);
});
test('indicadores de receita respeitam denominador, margem, moeda e origem',async t=>{
 const {scope,id}=await setup(t);
 const record={operation:'finance',source:'Relatório 4',method:'Último toque',post:id,cutoff:'2026-06-05',
  impressions:'1000',clicks:'50',leads:'10',buyers:'2',spend:'100,00',cost:'200',margin:'350',revenue:'500'};
 submit(scope,record);
 const d=history(scope)[0].data;
 assert.deepEqual(commercial(d),{ctr:.05,cpc:2,cpl:10,cac:100,conversion:.2,roi:.75,roas:5});
 assert.equal(commercial({clicks:0,spend:100}).cpc,null);
 assert.equal(commercial({cost:100}).roi,null);
 for(const bad of [{cutoff:'2027-01-01'},{leads:'1'},{source:''},{spend:'-4'},{spend:'300'}])
  assert.throws(()=>submit(scope,{...record,...bad}));
});
test('comparações orgânicas preservam separação de janelas e dados faltantes',()=>{
 const posts=[1,2,3,4].map(id=>({id,format:'post'}));
 const map=new Map(posts.map(({id})=>[id,{24:{due:start,measured:start,metrics:{total_interactions:id,reach:id===4?0:100}}}]));
 assert.deepEqual(compare(posts,map,24,'format','UTC'),[{key:'post',n:3,median:.02}]);
 assert.deepEqual(compare(posts,map,72,'format','UTC'),[]);
});
test('A/B evita conclusões por ruído, baixo volume, desequilíbrio ou distribuição orgânica',()=>{
 const plan={n:sampleSize(10,5),effect:5};
 assert.ok(plan.n>600&&plan.n<800);
 const r={na:1000,nb:1000,ya:100,yb:200,randomized:true};
 assert.match(evaluate(plan,r).verdict,/favorável a B/);
 assert.ok(evaluate(plan,r).low>0);
 assert.match(evaluate(plan,{...r,na:200}).verdict,/insuficiente/);
 assert.match(evaluate(plan,{...r,nb:1800}).verdict,/desequilíbrio/);
 assert.match(evaluate(plan,{...r,randomized:false}).verdict,/observacional/);
 assert.equal(evaluate(plan,{...r,yb:105}).verdict,'Inconclusivo');
 assert.throws(()=>evaluate(plan,{...r,yb:1100}));
});
test('plano A/B exige prazo e não permite reescrever o resultado final',async t=>{
 const {scope,at}=await setup(t);
 const parent=submit(scope,{operation:'experiment',dimension:'CTA',hypothesis:'Contato',a:'Agende',b:'Fale conosco',
  metric:'Contato confirmado',population:'Mesma audiência',base:'10',effect:'5',days:'7'});
 const final={operation:'result',parent,na:'1000',nb:'1000',ya:'100',yb:'200',source:'Experimento externo',randomized:'yes'};
 assert.throws(()=>submit(scope,final));
 at(168);submit(scope,final);
 assert.throws(()=>submit(scope,final));
});
test('PDCA exige ordem e evidência, compartilha apenas a correção autorizada',async t=>{
 const {scope,id}=await setup(t);
 const p=submit(scope,{operation:'plan',summary:'Hipótese privada',target:'Meta',post:id});
 assert.throws(()=>submit(scope,{operation:'act',parent:p,summary:'Pular'}));
 const done=submit(scope,{operation:'do',parent:p,summary:'Mudança'});
 assert.throws(()=>submit(scope,{operation:'check',parent:done,summary:'Análise'}));
 const checked=submit(scope,{operation:'check',parent:done,summary:'Análise',source:'Relatório'});
 submit(scope,{operation:'act',parent:checked,summary:'Manter CTA',share:'yes'});
 assert.throws(()=>submit(scope,{operation:'act',parent:checked,summary:'Duplicado'}));
 const calls=[];
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  calls.push(JSON.parse(JSON.parse(opts.body).messages[1].content));
  return Response.json({});
 });
 await generate(scope,1,randomUUID(),'Próximo');
 assert.deepEqual(calls[0].lessons,['Manter CTA']);
 assert.doesNotMatch(JSON.stringify(calls),/Hipótese privada/);
});
test('painel escapa HTML e restringe ações e visualização por empresa',async t=>{
 const {scope,id}=await setup(t);
 const other=['w','inexistente',email];
 assert.throws(()=>submit(other,{operation:'plan',post:id,summary:'X',target:'Y'}));
 assert.throws(()=>history(other));
 const app=express();
 app.use((req,res,next)=>{
  req.user={email};req.crmWorkspace={id:'w'};
  res.locals.page=(_,html)=>res.send(html);
  res.locals.form=(url,body)=>form(url,body,'token');next();
 });
 marketingRoutes(app);
 const server=app.listen(0,'127.0.0.1');
 t.after(()=>server.close());
 await new Promise(r=>server.once('listening',r));
 const url='http://127.0.0.1:'+server.address().port+'/admin/agentes/marketing/performance?workspace=w&company=';
 const html=await (await fetch(url+scope[1])).text();
 assert.match(html,/Teste &lt;script&gt;/);
 assert.doesNotMatch(html,/<script>/);
 assert.equal((await fetch(url+'inexistente')).status,404);
});
test('IA usa somente os dois grupos agregados, exige consentimento e aplica cota',async t=>{
 const {scope,id,at}=await setup(t);
 at(24);
 const request={account:scope[1],hours:'24',dimension:'format',consent:'yes'};
 await assert.rejects(reviewGroups(scope,request));
 for(let i=0;i<6;i++){
  const key=randomUUID(),piece=randomUUID();
  run(`INSERT INTO studio_pieces(workspace_id,company_id,id,version,actor,created,data,status)
   SELECT workspace_id,company_id,?,version,actor,created,data,status FROM studio_pieces WHERE id=(SELECT piece FROM ig_posts WHERE id=?)`,piece,id);
  run(`INSERT INTO ig_posts(workspace_id,company_id,id,piece,account,format,actor,created,status,ai,published,media)
   SELECT workspace_id,company_id,?,?,account,?,actor,created,status,ai,published,? FROM ig_posts WHERE id=?`,
   key,piece,i<3?'post':'reel',String(500+i),id);
  addWindows(scope,key,start);
  run("UPDATE performance_windows SET state='partial',measured=?,metrics=? WHERE post=? AND hours=24",Date.now(),JSON.stringify({total_interactions:i,reach:100}),key);
 }
 const outbound=[];
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  outbound.push(JSON.parse(JSON.parse(opts.body).messages[1].content));
  return Response.json({choices:[{message:{content:JSON.stringify({hypothesis:'Hipótese',test:'Mudar formato',limitation:'Não randomizado'})}}]});
 });
 await assert.rejects(reviewGroups(scope,{...request,consent:'no'}));
 for(let i=0;i<3;i++)await reviewGroups(scope,request);
 await assert.rejects(reviewGroups(scope,request));
 assert.equal(outbound.length,3);
 assert.deepEqual(outbound[0],{dimension:'format',hours:'24',groups:[{key:'reel',n:3,median:.04},{key:'post',n:3,median:.01}]});
 assert.equal(history(scope)[0].kind,'analysis');
});
test('dashboard usa somente o último relatório e a janela válida da publicação',async t=>{
 const {dashboard}=await import('../executive.js');
 const {scope,id,at}=await setup(t);
 const record={operation:'finance',source:'Relatório',method:'Último toque',post:id,cutoff:'2026-06-05',cost:'100',margin:'120'};
 submit(scope,record);
 submit(scope,{...record,margin:'180'});
 run("UPDATE performance_windows SET state='complete',measured=due,metrics=? WHERE post=? AND hours=24",JSON.stringify({total_interactions:5,reach:100}),id);
 at(25);
 const d=dashboard(scope);
 assert.equal(d.finance.length,1);
 assert.equal(d.finance[0].roi,.8);
 assert.equal(d.groups[0].items[0].median,.05);
 assert.equal(dashboard(scope,7,'72').groups[0].items.length,0);
 assert.equal(d.analysis,undefined);
});
