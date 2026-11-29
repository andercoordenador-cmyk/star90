import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHmac,randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

test('OpenWA and SDR preserve signed ingress, tenant scope, stage evidence and opt-out',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'star90-sdr-'));
 const database=join(directory,'sdr.sqlite');
 const channelKey='openwa-session-test-key';
 const customer='5511999001234';
 const sent=[];
 const gateway=createServer(async(req,res)=>{
  if(req.method==='GET'){
   res.writeHead(req.headers['x-api-key']===channelKey?200:401,{'Content-Type':'application/json'});
   return res.end(JSON.stringify({id:req.url.split('/').at(-1),status:'connected'}));
  }
  let raw='';
  for await(const chunk of req)raw+=chunk;
  sent.push({url:req.url,key:req.headers['x-api-key'],data:JSON.parse(raw)});
  res.writeHead(201,{'Content-Type':'application/json'});
  res.end(JSON.stringify({messageId:'provider-'+sent.length}));
 });
 await new Promise(resolve=>gateway.listen(0,'127.0.0.1',resolve));
 const portServer=createServer();
 await new Promise(resolve=>portServer.listen(0,'127.0.0.1',resolve));
 const port=portServer.address().port;
 await new Promise(resolve=>portServer.close(resolve));
 const base='http://127.0.0.1:'+port;
 const child=spawn(process.execPath,['server.js'],{env:{...process.env,NODE_ENV:'test',TURSO_DATABASE_URL:'',REQUIRE_TURSO:'0',
  DATABASE_PATH:database,SESSION_SECRET:'test-session-secret',ADMIN_EMAIL:'owner@example.test',ADMIN_PASSWORD:'Senha-local-90!',
  APP_URL:base,PORT:String(port),OPENAI_API_KEY:'',SDR_DEMO:'1',SDR_TOKEN_KEY:'f3'.repeat(32),
  OPENWA_GATEWAY_URL:'http://127.0.0.1:'+gateway.address().port},stdio:['ignore','pipe','pipe']});
 let logs='';
 child.stdout.on('data',chunk=>logs+=chunk);
 child.stderr.on('data',chunk=>logs+=chunk);
 t.after(async()=>{
  if(child.exitCode===null&&child.signalCode===null){child.kill();await once(child,'exit');}
  await new Promise(resolve=>gateway.close(resolve));
  await rm(directory,{recursive:true,force:true});
 });
 for(let i=0;!logs.includes('disponível na porta');i++){
  assert.ok(i<120&&child.exitCode===null,logs);
  await new Promise(resolve=>setTimeout(resolve,50));
 }
 function browser(){
  let cookie='',csrf='';
  return async(path,data,headers={})=>{
   const response=await fetch(base+path,{redirect:'manual',method:data?'POST':'GET',
    headers:{cookie,...headers,...(data?{'Content-Type':'application/x-www-form-urlencoded'}:{})},
    body:data?new URLSearchParams({_csrf:csrf,...data}):undefined});
   cookie=response.headers.get('set-cookie')?.split(';')[0]||cookie;
   const html=await response.text();
   csrf=html.match(/name="_csrf" value="([^"]+)"/)?.[1]||csrf;
   return {status:response.status,location:response.headers.get('location'),html};
  };
 }
 const admin=browser();
 await admin('/entrar');
 assert.equal((await admin('/entrar',{email:'owner@example.test',password:'Senha-local-90!'})).location,'/admin');
 await admin('/admin/crm');
 const path=(section,workspace='am-consultoria')=>'/admin/crm/sdr/'+section+'?workspace='+workspace;
 assert.equal((await admin(path('instalar'),{})).status,303);
 let page=await admin(path('configuracao'));
 assert.equal(page.status,200,logs);
 assert.match(page.html,/Salvar canal OpenWA/);
 const db=new DatabaseSync(database);
 t.after(()=>db.close());
 const config=db.prepare('SELECT data,version FROM crm_sdr_settings WHERE workspace_id=?').get('am-consultoria');
 const settings=JSON.parse(config.data);
 Object.assign(settings,{auto:true,always:true,start:'00:00',end:'23:59',days:[0,1,2,3,4,5,6],owner:'owner@example.test'});
 const stages=db.prepare('SELECT id,name FROM crm_pipeline_stages WHERE workspace_id=? AND pipeline_id=? ORDER BY position')
  .all('am-consultoria','moveis-planejados');
 assert.equal((await admin(path('salvar'),{settings:JSON.stringify(settings),stages:JSON.stringify(stages),version:String(config.version)})).status,303);
 assert.equal(JSON.parse(db.prepare('SELECT data FROM crm_sdr_settings WHERE workspace_id=?').get('am-consultoria').data).auto,true);
 const secret='openwa-webhook-signature-key-for-test';
 const session=randomUUID();
 assert.equal((await admin(path('openwa'),{session,token:channelKey,webhook:secret,label:'OpenWA piloto'})).status,303);
 page=await admin(path('configuracao'));
 assert.match(page.html,/OpenWA piloto/);
 assert.doesNotMatch(page.html,new RegExp(secret+'|'+channelKey));
 const webhook=async({id='event-one',body='Olá, quero saber mais',key=secret,isGroup=false}={})=>{
  const raw=JSON.stringify({event:'message.received',sessionId:session,data:{
   id,from:customer+'@c.us',chatId:customer+'@c.us',fromMe:false,isGroup,kind:isGroup?'group':'individual',
   type:'text',body,timestamp:Math.floor(Date.now()/1000)
  }});
  const signature='sha256='+createHmac('sha256',key).update(raw).digest('hex');
  return fetch(base+'/webhooks/sdr/openwa',{method:'POST',headers:{'Content-Type':'application/json','X-OpenWA-Signature':signature},body:raw});
 };
 assert.equal((await webhook({key:'invalid'})).status,401);
 assert.equal((await webhook({isGroup:true})).status,200);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM crm_sdr_messages').get().n,0);
 assert.equal((await webhook()).status,200);
 assert.equal((await webhook()).status,200);
 const live=db.prepare("SELECT id,lead_id FROM crm_sdr_messages WHERE provider_id='event-one'").get();
 assert.ok(live);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM crm_sdr_messages WHERE lead_id=?').get(live.lead_id).n,1);
 const kanban=lead=>'/admin/crm/kanban?workspace=am-consultoria&pipeline=moveis-planejados&lead='+lead;
 assert.match((await admin(kanban(live.lead_id))).html,/Olá, quero saber mais/);
 assert.equal((await admin(path('lead/'+live.lead_id+'/modo'),{mode:'human'})).status,303);
 const channel=db.prepare('SELECT id FROM crm_sdr_channels WHERE external_id=?').get(session).id;
 const send={channel,recipient:customer+'@c.us',text:'Vamos conversar sobre seu ambiente?',nonce:randomUUID(),confirm:'yes'};
 assert.equal((await admin(path('lead/'+live.lead_id+'/mensagem'),send)).status,303);
 assert.equal((await admin(path('lead/'+live.lead_id+'/mensagem'),send)).status,303);
 assert.deepEqual(sent,[{url:'/api/sessions/'+session+'/messages/send-text',key:channelKey,data:{chatId:customer+'@c.us',text:send.text}}]);
 assert.equal((await webhook({id:'event-stop',body:'Não quero mais receber mensagens'})).status,200);
 assert.equal((await admin(path('lead/'+live.lead_id+'/mensagem'),{...send,nonce:randomUUID()})).status,303);
 assert.equal(sent.length,1);
 assert.match((await admin(kanban(live.lead_id))).html,/Cliente pediu para interromper o contato/);

 const simulate=text=>admin(path('demo'),{contact:'5511987654321',platform:'openwa',text});
 assert.equal((await simulate('Olá')).status,303);
 const demo=db.prepare("SELECT lead_id FROM crm_sdr_messages WHERE body='Olá' AND direction='in'").get().lead_id;
 assert.equal(db.prepare('SELECT stage_id FROM crm_lead_pipeline WHERE lead_id=?').get(demo).stage_id,'attending');
 assert.equal((await simulate('ambiente: cozinha; cidade: São Paulo; fase: obra; prazo: dezembro')).status,303);
 assert.equal(db.prepare('SELECT stage_id FROM crm_lead_pipeline WHERE lead_id=?').get(demo).stage_id,'qualified');
 const ficha=await admin(kanban(demo));
 assert.equal(ficha.status,200,logs);
 assert.match(ficha.html,/Qualificado/);
 assert.match(ficha.html,/Mensagem de evidência/);
 assert.match(ficha.html,/Atendimento humano/);
 assert.match(ficha.html,/cozinha/);
 assert.match((await admin(path('indicadores'))).html,/1 de 2 leads/);
 const summary=await admin('/admin/crm/kanban?workspace=am-consultoria&pipeline=moveis-planejados',null,{'X-Star90-Kanban':'refresh'});
 assert.match(JSON.parse(summary.html).columns,/Qualificado/);

 const create=await admin(path('empresa'),{company:'Loja Dois',email:'outro@example.test'});
 assert.equal(create.status,303);
 const workspace=new URL(create.location,base).searchParams.get('workspace');
 const invited=await admin(create.location);
 const invite=invited.html.match(/value="https?:\/\/[^/]+(\/senha\/[^"]+)"/)?.[1];
 assert.ok(invite,logs);
 const other=browser();
 assert.equal((await other(invite)).status,200);
 assert.equal((await other(invite,{password:'Senha-loja-90!',confirm:'Senha-loja-90!'})).status,303);
 await other('/entrar');
 assert.equal((await other('/entrar',{email:'outro@example.test',password:'Senha-loja-90!'})).location,'/admin/crm');
 await other('/admin/crm');
 assert.equal((await other('/admin')).status,403);
 assert.equal((await other(kanban(live.lead_id))).status,404);
 assert.equal((await other(path('configuracao'))).status,404);
 assert.equal((await other(path('lead/'+live.lead_id+'/mensagem',workspace),send)).status,404);
 assert.equal(sent.length,1);
 assert.doesNotMatch((await other(create.location)).html,/OpenWA piloto/);
});
