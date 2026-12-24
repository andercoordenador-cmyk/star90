import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {randomBytes} from 'node:crypto';
import sharp from 'sharp';

const email='owner@example.test',a=['w','a',email],b=['w','b',email];
Object.assign(process.env,{DATABASE_PATH:':memory:',TURSO_DATABASE_URL:'',REQUIRE_TURSO:'0',
 APP_URL:'https://star.example.test',META_INSTAGRAM_APP_ID:'1234',META_INSTAGRAM_APP_SECRET:'fixture',
 SDR_TOKEN_KEY:randomBytes(32).toString('hex'),MARKETING_IG_PUBLISH:'1',
 MARKETING_ACCESS:JSON.stringify([a,b].map(([workspace,company])=>({workspace,company,email})))});
const {get,run}=await import('../db.js');
const {save,fields}=await import('../marketing.js');
const {savePiece,reviewPiece}=await import('../studio.js');
const {authorize,consume,connect,refresh,authorized,accountFor,disconnect,publishScope,insightScope}=await import('../ig-account.js');
const {assetRoute,prepare,postFor,check,publish,cancel,measure}=await import('../ig-posts.js');
const {marketingRoutes}=await import('../marketing-routes.js');
const {form}=await import('../view.js');
run("INSERT INTO users(email,password) VALUES (?,'x')",email);
run("INSERT INTO crm_workspaces(id,name) VALUES ('w','Workspace')");
run("INSERT INTO crm_memberships(workspace_id,user_email,role) VALUES ('w',?,'owner')",email);
for(const scope of [a,b]){
 run("INSERT INTO crm_companies(workspace_id,id,name) VALUES ('w',?,?)",scope[1],scope[1]);
 save(scope,0,{...Object.fromEntries(Object.keys(fields).map(k=>[k,'Teste'])),team:['copy']});
}
const session='session-fixture';
const login={username:'@horizonte',publish:'yes',insights:'yes'};
function start(scope=a,body=login){
 return new URL(authorize(scope,session,body)).searchParams.get('state');
}
function flow(scope=a,body=login){
 return consume(session,email,start(scope,body));
}
const scopes=['instagram_business_basic',publishScope,insightScope].join(',');
function provider(t,extra={}){
 const events=[],original=globalThis.fetch;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  if(url.startsWith('http://127.0.0.1'))return original(url,options);
  const u=new URL(url),path=u.pathname.replace(/^\/v27.0/,'');
  const json=Response.json.bind(Response);
  events.push({path,body:options.body});
  assert.equal(options.redirect,'error');
  if(path==='/oauth/access_token')return json({data:[{access_token:'short',permissions:extra.permissions??scopes}]});
  if(path==='/access_token'||path==='/refresh_access_token')return json({access_token:'private-fixture-token',expires_in:5184000});
  assert.equal(options.headers.Authorization,'Bearer private-fixture-token');
  if(path==='/me')return json({username:extra.username||'horizonte',account_type:extra.kind||'BUSINESS',user_id:'456'});
  if(path==='/456/media')return json({id:String(events.length+100)});
  if(path==='/456/media_publish'){
   if(extra.uncertain)throw Error('timeout');
   return json({id:'999'});
  }
  if(path==='/999/insights'){
   const name=u.searchParams.get('metric');
   return json({data:!['views','total_interactions'].includes(name)?[]:[{name,values:[{value:name==='views'?72:0}]}]});
  }
  if(/^\/\d+$/.test(path))return json({status_code:extra.state||'FINISHED'});
  throw Error('unexpected endpoint');
 });
 return events;
}
const piece=async()=>savePiece(a,{brand:'Horizonte',version:1,campaign:'Educativa',rights:'yes',base:'#102030',accent:'#fcad35',
 attention:'Uma ideia',interest:'Conheça',desire:'Seu negócio',action:'Acesse',link:''});
const payload=(id,format='post')=>({piece:id,format,username:'horizonte',confirm:'yes',ai:'yes',revision:accountFor(a).revision});
async function approved(){
 const id=await piece();
 assert.equal(reviewPiece(a,id,'approved'),true);
 return id;
}
test('OAuth vincula sessão, usuário e empresa com state de uso único',()=>{
 const url=new URL(authorize(a,session,login)),state=url.searchParams.get('state');
 assert.equal(url.hostname,'www.instagram.com');
 assert.equal(url.searchParams.get('scope'),scopes);
 assert.equal(url.searchParams.get('redirect_uri'),'https://star.example.test/admin/agentes/marketing/instagram/callback');
 assert.equal(consume('outro',email,state),undefined);
 assert.equal(consume(session,'outro',state),undefined);
 assert.equal(consume(session,email,state).company_id,'a');
 assert.equal(consume(session,email,state),undefined);
 const expired=start();
 run('UPDATE ig_auth_requests SET expires=1');
 assert.equal(consume(session,email,expired),undefined);
});
test('rejeita conta divergente e permissões incompletas',async t=>{
 provider(t,{username:'outra'});
 await assert.rejects(connect(flow(),'code'));
 t.mock.restoreAll();
 provider(t,{permissions:'instagram_business_basic'});
 await assert.rejects(connect(flow(),'code'));
 assert.equal(accountFor(a),undefined);
});
test('credencial cifrada, vínculo exclusivo e renovação após 24 horas',async t=>{
 const events=provider(t);
 await connect(flow(),'code');
 const record=accountFor(a);
 assert.doesNotMatch(record.credential,/private-fixture-token/);
 assert.equal(authorized(a).token,'private-fixture-token');
 await assert.rejects(connect(flow(b),'code'));
 assert.equal(accountFor(b),undefined);
 await assert.rejects(refresh(a));
 run('UPDATE ig_accounts SET issued=issued-90000000');
 await refresh(a);
 assert.notEqual(accountFor(a).revision,record.revision);
 assert.ok(events.every(r=>!r.path.includes('subscribed_apps')));
 run('UPDATE ig_accounts SET expires=1');
 assert.throws(()=>authorized(a));
 await connect(flow(),'code');
});
test('somente arte aprovada, com flag ativa e acesso ao workspace',async t=>{
 const events=provider(t);
 const id=await piece();
 await assert.rejects(prepare(a,payload(id)));
 assert.ok(reviewPiece(a,id,'approved'));
 process.env.MARKETING_IG_PUBLISH='0';
 await assert.rejects(prepare(a,payload(id)));
 process.env.MARKETING_IG_PUBLISH='1';
 await assert.rejects(prepare(b,payload(id)));
 assert.equal(events.length,0);
});
test('JPEG temporário, validação de conta, uma publicação e métricas com lacunas',async t=>{
 const events=provider(t);
 const app=express();
 assetRoute(app);
 const server=app.listen(0,'127.0.0.1');
 t.after(()=>server.close());
 await new Promise(r=>server.once('listening',r));
 const body=payload(await approved()),id=await prepare(a,body);
 const uri=new URL(events[0].body.get('image_url'));
 const local='http://127.0.0.1:'+server.address().port+uri.pathname;
 assert.equal(uri.origin,process.env.APP_URL);
 const image=await fetch(local);
 assert.equal(image.headers.get('content-type'),'image/jpeg');
 assert.equal((await sharp(Buffer.from(await image.arrayBuffer())).metadata()).width,1080);
 assert.equal((await fetch(local,{headers:{Range:'bytes=0-99'}})).status,206);
 assert.equal(postFor(b,id),undefined);
 await assert.rejects(publish(a,id,body));
 await check(a,id);
 await assert.rejects(publish(a,id,{...body,username:'outra'}));
 await Promise.allSettled([publish(a,id,body),publish(a,id,body)]);
 assert.equal(events.filter(e=>e.path.endsWith('media_publish')).length,1);
 assert.equal(postFor(a,id).media,'999');
 assert.equal(get('SELECT count(*) AS n FROM performance_windows WHERE post=?',id).n,4);
 await assert.rejects(prepare(a,body));
 assert.equal((await fetch(local)).status,404);
 await measure(a,id);
 assert.deepEqual(JSON.parse(postFor(a,id).metrics),{views:72,total_interactions:0});
});
test('carrossel espera os quatro itens e só depois prepara o contêiner pai',async t=>{
 const events=provider(t);
 const id=await prepare(a,payload(await approved(),'carousel'));
 assert.equal(postFor(a,id).status,'children');
 assert.ok(events.every(e=>e.body.get('is_carousel_item')==='true'&&!e.body.has('caption')));
 await check(a,id);
 assert.equal(events.at(-1).body.get('media_type'),'CAROUSEL');
 assert.equal(events.at(-1).body.get('children').split(',').length,4);
 await check(a,id);
 assert.equal(postFor(a,id).status,'ready');
 cancel(a,id);
 assert.equal(postFor(a,id).status,'cancelled');
});
test('Story sem legenda e espera mínima por consulta',async t=>{
 const events=provider(t,{state:'IN_PROGRESS'});
 const id=await prepare(a,payload(await approved(),'story2'));
 assert.equal(events[0].body.get('media_type'),'STORIES');
 assert.equal(events[0].body.has('caption'),false);
 await check(a,id);
 await assert.rejects(check(a,id));
 cancel(a,id);
});
test('falha no envio bloqueia repetição e aceita confirmação remota posterior',async t=>{
 const extra={uncertain:true};
 const events=provider(t,extra);
 const body=payload(await approved()),id=await prepare(a,body);
 await check(a,id);
 await assert.rejects(publish(a,id,body));
 assert.equal(postFor(a,id).status,'uncertain');
 await assert.rejects(publish(a,id,body));
 await assert.rejects(prepare(a,body));
 assert.throws(()=>cancel(a,id));
 run('UPDATE ig_posts SET checked=1 WHERE id=?',id);
 extra.state='PUBLISHED';
 await check(a,id);
 assert.equal(postFor(a,id).status,'confirmed');
 assert.equal(events.filter(e=>e.path.endsWith('media_publish')).length,1);
});
test('rotas protegem callback, não mostram segredo e não alteram o SDR',async t=>{
 provider(t);
 const app=express();
 app.use((req,res,next)=>{
  req.user={email};req.sessionID=session;req.crmWorkspace={id:'w'};
  res.locals.page=(_,body)=>res.send(body);
  res.locals.form=(url,body)=>form(url,body,'token');
  res.locals.go=url=>res.redirect(303,url);
  next();
 });
 marketingRoutes(app);
 const server=app.listen(0,'127.0.0.1');
 t.after(()=>server.close());
 await new Promise(r=>server.once('listening',r));
 const url='http://127.0.0.1:'+server.address().port+'/admin/agentes/marketing/instagram';
 const page=await (await fetch(url+'?workspace=w&company=a')).text();
 assert.match(page,/@horizonte/);
 assert.doesNotMatch(page,/private-fixture-token/);
 assert.equal((await fetch(url+'/callback?state=invalid')).status,403);
 const callback=url+'/callback?state='+start()+'&code=ok';
 assert.equal((await fetch(callback,{redirect:'manual'})).status,303);
 assert.equal((await fetch(callback)).status,403);
 assert.equal(get('SELECT count(*) n FROM crm_sdr_channels').n,0);
});
test('Reel renderizado em MP4 respeita o contêiner e não contém edit list',async t=>{
 const events=provider(t);
 const app=express();
 assetRoute(app);
 const server=app.listen(0,'127.0.0.1');
 t.after(()=>server.close());
 await new Promise(r=>server.once('listening',r));
 const id=await prepare(a,payload(await approved(),'reel'));
 const fields=events[0].body;
 assert.equal(fields.get('media_type'),'REELS');
 const asset='http://127.0.0.1:'+server.address().port+new URL(fields.get('video_url')).pathname;
 const response=await fetch(asset);
 assert.equal(response.headers.get('content-type'),'video/mp4');
 const bytes=Buffer.from(await response.arrayBuffer());
 assert.ok(bytes.indexOf('moov')>0&&bytes.indexOf('moov')<bytes.indexOf('mdat'));
 assert.equal(bytes.subarray(0,bytes.indexOf('mdat')).includes('elst'),false);
 cancel(a,id);
 assert.equal((await fetch(asset)).status,404);
});
test('edição durante o preparo impede publicação',async t=>{
 provider(t);
 const body=payload(await approved()),id=await prepare(a,body);
 await check(a,id);
 run("UPDATE studio_pieces SET status='rejected' WHERE id=?",body.piece);
 await assert.rejects(publish(a,id,body));
 cancel(a,id);
});
test('desconexão remove credenciais e cancela pendências',async t=>{
 provider(t);
 const body=payload(await approved()),id=await prepare(a,body);
 const pending=flow();
 disconnect(a);
 assert.equal(accountFor(a),undefined);
 assert.equal(postFor(a,id).status,'cancelled');
 await assert.rejects(connect(pending,'code'));
});

test('piloto unificado restringe conta, empresa, autorização e destinos',async t=>{
 const {pilot}=await import('../ig-pilot.js');
 const {agencyFetch}=await import('../star-runtime.js');
 const old={...process.env};
 t.after(()=>{delete process.env.PILOT_ONLY;Object.assign(process.env,old)});
 Object.assign(process.env,{PILOT_ONLY:'1',META_INSTAGRAM_APP_ID:pilot.app,APP_URL:pilot.origin});
 const body={username:pilot.username};
 for(const extra of [{publish:'yes'},{insights:'yes'},{username:'outra'}])
  assert.throws(()=>authorize(a,'sess',{...body,...extra}));
 let business='wrong',id='123';
 const send=agencyFetch((url,opts)=>{
  const path=new URL(url).pathname;
  assert.equal(opts.redirect,'error');
  if(path.endsWith('/access_token')){
   const params=new URL(url).searchParams;
   assert.equal(params.get('redirect_uri'),pilot.origin+'/admin/agentes/marketing/instagram/callback');
   if(params.get('code')==='denied')return Response.json({error:{code:100,message:'private'}},{status:400});
   return Response.json({access_token:'fake-test-token'});
  }
  assert.equal(opts.headers.Authorization,'Bearer fake-test-token');
  return Response.json(path.endsWith('/me')?{client_business_id:business}:{data:[{id,username:body.username}]});
 });
 t.mock.method(globalThis,'fetch',send);
 assert.throws(()=>send('https://graph.facebook.com/v27.0/me',{method:'POST'}));
 assert.throws(()=>send('https://graph.facebook.com/v27.0/me/media_publish'));
 function start(){
  const u=new URL(authorize(a,'sess',body));
  assert.equal(u.origin,'https://www.facebook.com');
  assert.equal(u.searchParams.get('config_id'),pilot.configuration);
  const state=u.searchParams.get('state');
  assert.equal(consume('bad',email,state),undefined);
  const r=consume('sess',email,state);
  assert.equal(consume('sess',email,state),undefined);
  return r;
 }
 await assert.rejects(connect(start(),'denied'),{message:'Falha na etapa de troca do código (Meta 100).'});
 await assert.rejects(connect(start(),'code'),/identificação do portfólio/);
 business=pilot.business;
 await assert.rejects(connect(start(),'code'));
 id=pilot.account;
 await connect(start(),'code');
 assert.equal(accountFor(a).scopes,'instagram_basic');
 assert.equal(authorized(a,'instagram_basic').token,'fake-test-token');
 assert.throws(()=>authorized(a,publishScope));
 await assert.rejects(refresh(a));
 disconnect(a);
});
test('diagnóstico restringe leituras e escapa legendas',async()=>{
 const {renderReview}=await import('../ig-review.js');
 const {agencyFetch}=await import('../star-runtime.js');
 const {readUrls}=await import('../ig-pilot.js');
 const send=agencyFetch(()=>true);
 for(const url of Object.values(readUrls)){
  assert.equal(send(url),true);
  assert.throws(()=>send(url,{method:'POST'}));
  assert.throws(()=>send(url+'&fields=messages'));
 }
 const html=renderReview(null,[{caption:'STAR 90? <script>',media_type:'IMAGE',permalink:'javascript:bad'}]);
 assert.match(html,/Menções ao STAR 90 em 1/);
 assert.doesNotMatch(html,/<script>|javascript:/);
});
