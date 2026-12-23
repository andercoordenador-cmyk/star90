import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {after} from 'node:test';
const dir=mkdtempSync(join(tmpdir(),'calendar-'));
Object.assign(process.env,{DATABASE_PATH:join(dir,'db.sqlite'),TURSO_DATABASE_URL:'',REQUIRE_TURSO:'0',APP_URL:'https://star.example.test',
 META_INSTAGRAM_APP_ID:'123',META_INSTAGRAM_APP_SECRET:'fixture',SDR_TOKEN_KEY:randomBytes(32).toString('hex'),
 MARKETING_IG_PUBLISH:'1',MARKETING_SCHEDULER:'1',MARKETING_PAUSED:'0'});
const {run,get,db}=await import('../db.js');
after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
const {save,fields}=await import('../marketing.js');
const {savePiece,reviewPiece}=await import('../studio.js');
const {authorize,consume,connect,accountFor,publishScope}=await import('../ig-account.js');
const {localTime,fromLocal,minute,jobFor,policy}=await import('../editorial-policy.js');
const {pause,setPolicy,schedule,nextSlot,decideSchedule,tickEditorial}=await import('../editorial.js');
const {postFor,publish}=await import('../ig-posts.js');
const email='gestor@example.test',zone='America/Sao_Paulo';
const start=Date.UTC(2026,7,3,12);
run("INSERT INTO users(email,password) VALUES (?,'x')",email);
run("INSERT INTO crm_workspaces(id,name) VALUES ('w','Workspace')");
run("INSERT INTO crm_memberships(workspace_id,user_email,role) VALUES ('w',?,'owner')",email);
let count=0;
async function setup(t,mode='auto'){
 t.mock.timers.enable({apis:['Date'],now:start});
 const n=String(++count),scope=['w',n,email];
 const other=['w','other',email];
 process.env.MARKETING_ACCESS=JSON.stringify([{workspace:'w',company:n,email}]);
 run("INSERT INTO crm_companies(workspace_id,id,name) VALUES ('w',?,?)",n,n);
 save(scope,0,{...Object.fromEntries(Object.keys(fields).map(k=>[k,'Teste'])),team:['copy']});
 const events=[],mock={};
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  const path=new URL(url).pathname.replace(/^\/v27.0/,'');
  const json=Response.json.bind(Response);
  events.push({path,body:opts.body});
  if(path==='/oauth/access_token')return json({access_token:'short',permissions:'instagram_business_basic,'+publishScope});
  if(path==='/access_token'||path==='/refresh_access_token')return json({access_token:'fixture',expires_in:5184000});
  if(path==='/me')return json({user_id:n,username:'horizonte',account_type:'BUSINESS'});
  if(path.endsWith('/media')){
   if(mock.pause)pause(scope,true);
   return json({id:'9001'});
  }
  if(path==='/9001')return json({status_code:mock.state||'FINISHED'});
  if(path.endsWith('/media_publish')){
   if(mock.timeout)throw Error('timeout');
   return json({id:'9002'});
  }
  throw Error('Rota externa não prevista');
 });
 const state=new URL(authorize(scope,'session',{username:'horizonte',publish:'yes'})).searchParams.get('state');
 await connect(consume('session',email,state),'code');
 const settings={mode,consent:'yes',daily:2,gap:60,preferred:'10:00'};
 setPolicy(scope,settings);
 const piece=await savePiece(scope,{version:1,rights:'yes',brand:'Marca',campaign:'Educativa',base:'#152942',accent:'#ff9900',
  attention:'Atenção',interest:'Interesse',desire:'Desejo',action:'Ligue',link:''});
 reviewPiece(scope,piece,'approved');
 const when=localTime(start+20*minute,zone);
 const body={mode,piece,format:'post',ai:'yes',sensitive:'no',revision:accountFor(scope).revision,username:'horizonte',confirm:'yes',when};
 const at=m=>t.mock.timers.setTime(start+m*minute);
 const sent=()=>events.filter(e=>e.path.endsWith('/media_publish')).length;
 t.after(()=>{
  run("UPDATE editorial_jobs SET state='cancelled' WHERE company_id=? AND state IN ('working','pending','queued')",n);
  process.env.MARKETING_PAUSED='0';
  process.env.MARKETING_SCHEDULER='1';
 });
 return {scope,other,events,mock,settings,body,at,sent};
}
test('data no fuso da empresa, horário inexistente e ambíguo',()=>{
 assert.equal(fromLocal('2026-08-03T09:00',zone),start);
 assert.ok(Number.isNaN(fromLocal('2026-02-30T09:00',zone)));
 assert.ok(Number.isNaN(fromLocal('2026-03-08T02:30','America/New_York')));
 assert.ok(Number.isNaN(fromLocal('2026-11-01T01:30','America/New_York')));
});
test('manual registra lembrete sem enviar, com limites e isolamento',async t=>{
 const {scope,other,body,at,sent}=await setup(t,'manual');
 assert.equal(nextSlot(scope),'2026-08-03T10:00');
 const id=schedule(scope,body);
 assert.equal(jobFor(scope,id).state,'manual');
 assert.equal(jobFor(other,id),undefined);
 assert.throws(()=>decideSchedule(other,id,'done'));
 assert.throws(()=>schedule(scope,{...body,format:'carousel'}));
 assert.equal(nextSlot(scope),'2026-08-04T10:00');
 at(20);await tickEditorial();
 assert.equal(postFor(scope,id),undefined);
 decideSchedule(scope,id,'done');
 assert.equal(sent(),0);
});
test('semiautomático exige aprovação, respeita horário e não repete na concorrência',async t=>{
 const {scope,body,at,sent}=await setup(t,'semi');
 const id=schedule(scope,body);
 at(10);await tickEditorial();
 assert.equal(jobFor(scope,id).state,'pending');
 assert.equal(postFor(scope,id),undefined);
 decideSchedule(scope,id,'approve');
 assert.throws(()=>decideSchedule(scope,id,'approve'));
 await Promise.all([tickEditorial(),tickEditorial()]);
 assert.equal(postFor(scope,id).status,'waiting');
 at(12);await tickEditorial();
 assert.equal(postFor(scope,id).status,'ready');
 await assert.rejects(publish(scope,id,body));
 assert.equal(sent(),0);
 at(20);await Promise.all([tickEditorial(),tickEditorial()]);
 assert.equal(jobFor(scope,id).state,'published');
 assert.equal(sent(),1);
});
test('conteúdo sensível continua pendente no modo automático e expira sem aprovação',async t=>{
 const {scope,body,at,sent}=await setup(t);
 const id=schedule(scope,{...body,sensitive:'yes'});
 assert.equal(jobFor(scope,id).state,'pending');
 at(20);await tickEditorial();
 assert.equal(jobFor(scope,id).state,'missed');
 assert.equal(sent(),0);
});
test('pausa no meio de carrossel bloqueia novos envios e cancela preparo incompleto',async t=>{
 const {scope,body,at,events,mock}=await setup(t);
 mock.pause=true;
 const id=schedule(scope,{...body,format:'carousel'});
 at(10);await tickEditorial();
 assert.equal(policy(scope).paused,1);
 assert.equal(events.filter(e=>e.path.endsWith('/media')).length,1);
 assert.equal(jobFor(scope,id).state,'failed');
});
test('pausa local e geral antes de publicar, retomada dentro da janela',async t=>{
 const {scope,body,at,sent}=await setup(t);
 const id=schedule(scope,body);
 at(10);await tickEditorial();
 at(12);await tickEditorial();
 pause(scope,true);
 at(20);await tickEditorial();
 assert.equal(sent(),0);
 pause(scope,false);process.env.MARKETING_PAUSED='1';
 await tickEditorial();assert.equal(sent(),0);
 process.env.MARKETING_PAUSED='0';at(22);await tickEditorial();
 assert.equal(sent(),1);
 assert.equal(jobFor(scope,id).state,'published');
});
test('troca de modo cancela compromissos e não reaproveita aprovação',async t=>{
 const {scope,body,at,settings,sent}=await setup(t);
 const id=schedule(scope,body);
 at(10);await tickEditorial();
 setPolicy(scope,{...settings,mode:'manual'});
 assert.equal(jobFor(scope,id).state,'cancelled');
 assert.equal(postFor(scope,id).status,'cancelled');
 at(20);await tickEditorial();
 assert.equal(sent(),0);
});
test('bloqueio por revogação de acesso e expiração da janela',async t=>{
 const {scope,body,at,sent}=await setup(t);
 const id=schedule(scope,body);
 const later=schedule(scope,{...body,format:'carousel',when:localTime(start+90*minute,zone)});
 process.env.MARKETING_ACCESS='[]';
 at(10);await tickEditorial();
 assert.equal(jobFor(scope,id).state,'failed');
 at(101);await tickEditorial();
 assert.equal(jobFor(scope,later).state,'missed');
 assert.equal(sent(),0);
});
test('reinício preserva mídia e fila em SQLite, sem sessão de navegador',async t=>{
 const {scope,body,at,events,sent}=await setup(t);
 const id=schedule(scope,body);
 at(10);await tickEditorial();
 const key=new URL(events.find(e=>e.path.endsWith('/media')).body.get('image_url')).pathname.split('/').at(-1);
 const source=`Date.now=()=>${start+12*minute};
 const {mediaKey,mediaBytes}=await import('./ig-media.js');
 const {tickEditorial}=await import('./editorial.js');
 const item=mediaKey(process.env.TEST_KEY);
 if(mediaBytes(item,0,1).toString('hex')!=='ffd8')throw Error('JPEG inválido');
 globalThis.fetch=async u=>{if(!u.includes('/9001?'))throw Error('endpoint');return Response.json({status_code:'FINISHED'})};
 await tickEditorial();`;
 const child=spawnSync(process.execPath,['--input-type=module','-e',source],{env:{...process.env,TEST_KEY:key},encoding:'utf8'});
 assert.equal(child.status,0,child.stderr);
 assert.equal(postFor(scope,id).status,'ready');
 at(20);await tickEditorial();
 assert.equal(sent(),1);
});
test('timeout do provedor mantém reserva sem segunda publicação',async t=>{
 const {scope,body,at,sent,mock}=await setup(t);
 const id=schedule(scope,body);
 at(10);await tickEditorial();at(12);await tickEditorial();
 mock.timeout=true;
 at(20);await tickEditorial();at(22);await tickEditorial();
 assert.equal(jobFor(scope,id).state,'uncertain');
 assert.equal(sent(),1);
 assert.throws(()=>decideSchedule(scope,id,'cancel'));
});
test('renovação exige adesão e respeita pausa',async t=>{
 const {scope,events,settings}=await setup(t);
 run('UPDATE ig_accounts SET issued=?,expires=? WHERE company_id=?',start-2*86400000,start+86400000,scope[1]);
 setPolicy(scope,{...settings,renew:'yes'});
 pause(scope,true);await tickEditorial();
 assert.equal(events.filter(e=>e.path==='/refresh_access_token').length,0);
 pause(scope,false);await tickEditorial();await tickEditorial();
 assert.equal(events.filter(e=>e.path==='/refresh_access_token').length,1);
});
test('pausa global exige operador, trava o preparo e persiste até retomada',async t=>{
 const {scope,body,at}=await setup(t);
 const {pauseAll}=await import('../editorial.js');
 const id=schedule(scope,body);
 process.env.MARKETING_OPERATORS='';
 assert.throws(()=>pauseAll(scope,true));
 process.env.MARKETING_OPERATORS=email;
 pauseAll(scope,true);
 at(10);await tickEditorial();
 assert.equal(postFor(scope,id),undefined);
 pauseAll(scope,false);
 await tickEditorial();
 assert.equal(postFor(scope,id).status,'waiting');
 delete process.env.MARKETING_OPERATORS;
});
test('conteúdo diário usa o sinal do próprio radar uma vez e permanece em revisão',async t=>{
 const {scope,settings}=await setup(t);
 process.env.AGENCY_GROQ_API_KEY='fixture';
 t.after(()=>{delete process.env.AGENCY_GROQ_API_KEY;});
 setPolicy(scope,{...settings,drafts:'yes'});
 run('INSERT INTO radar_settings VALUES(?,?,?,?,1,?)',...scope,'{}','fixture');
 run("INSERT INTO radar_runs VALUES(?,?,?,1,?,?,'done',1,?)",scope[0],scope[1],'2026-08-03',start,'token',JSON.stringify({items:[{title:'Tema da marca'}]}));
 const outputs=[{agent:'copy',journey:'Pesquisa',brief:'Objetivo'},
  {attention:'Uma ideia',interest:'Interesse',desire:'Desejo',action:'Contato'},
  {ok:true,feedback:'Ok'},{ok:true,feedback:'Ok'}];
 t.mock.restoreAll();
 let calls=0;
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  assert.equal(url,'https://api.groq.com/openai/v1/chat/completions');
  assert.match(opts.body,/Tema da marca/);
  return Response.json({choices:[{message:{content:JSON.stringify(outputs[calls++])}}]});
 });
 await tickEditorial();await tickEditorial();
 assert.equal(calls,4);
 assert.equal(get('SELECT status FROM marketing_drafts WHERE company_id=?',scope[1]).status,'review');
 assert.equal(get('SELECT count(*) AS n FROM editorial_jobs WHERE company_id=?',scope[1]).n,0);
});
test('execução revalida limites de frequência e não envia após tolerância',async t=>{
 const {scope,body,at,sent}=await setup(t);
 const first=schedule(scope,body);
 at(10);await tickEditorial();at(12);await tickEditorial();at(20);await tickEditorial();
 assert.equal(jobFor(scope,first).state,'published');
 const proposed={...body,format:'story0',when:localTime(start+40*minute,zone)};
 assert.throws(()=>schedule(scope,proposed));
 setPolicy(scope,{mode:'auto',consent:'yes',daily:2,gap:15,preferred:'10:00'});
 const next=schedule(scope,proposed);
 setPolicy(scope,{mode:'auto',consent:'yes',daily:2,gap:60,preferred:'10:00'});
 at(30);await tickEditorial();at(32);await tickEditorial();at(40);await tickEditorial();
 assert.equal(sent(),1);
 at(51);await tickEditorial();
 assert.equal(jobFor(scope,next).state,'missed');
 assert.equal(sent(),1);
});
test('agendador desligado impede preparo, mídia temporária expira no banco',async t=>{
 const {scope,body,at}=await setup(t);
 const {purgeMedia}=await import('../ig-media.js');
 const id=schedule(scope,body);
 process.env.MARKETING_SCHEDULER='0';
 at(10);await tickEditorial();
 assert.equal(postFor(scope,id),undefined);
 process.env.MARKETING_SCHEDULER='1';
 await tickEditorial();
 const digest=get('SELECT digest FROM ig_asset_keys WHERE post=?',id).digest;
 assert.ok(get('SELECT 1 FROM ig_asset_chunks WHERE digest=?',digest));
 at(31);purgeMedia();
 assert.equal(get('SELECT 1 FROM ig_asset_chunks WHERE digest=?',digest),undefined);
 assert.equal(get('SELECT 1 FROM ig_asset_keys WHERE post=?',id),undefined);
});
