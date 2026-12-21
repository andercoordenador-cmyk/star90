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
 let connection='ready';
 const gateway=createServer(async(req,res)=>{
  if(req.method==='GET'){
   res.writeHead(req.headers['x-api-key']===channelKey?200:401,{'Content-Type':'application/json'});
   return res.end(JSON.stringify({id:req.url.split('/').at(-1),status:connection}));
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
 const child=spawn(process.execPath,['--import','./test-support/instagram.mjs','server.js'],{env:{...process.env,NODE_ENV:'test',TURSO_DATABASE_URL:'',REQUIRE_TURSO:'0',
  DATABASE_PATH:database,SESSION_SECRET:'test-session-secret'.repeat(3),ADMIN_EMAIL:'owner@example.test',ADMIN_PASSWORD:'Senha-local-90!',
  APP_URL:base,PORT:String(port),CRM_ENABLED:'1',OPENAI_API_KEY:'',SDR_DEMO:'1',SDR_TOKEN_KEY:'f3'.repeat(32),
  META_INSTAGRAM_APP_ID:'737242',META_INSTAGRAM_APP_SECRET:'test-instagram-secret',META_INSTAGRAM_VERIFY_TOKEN:'instagram-webhook-test',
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
 const local={workspace:'am-consultoria',gateway:'https://star90-test.trycloudflare.com',id:randomUUID(),token:'owa_k1_'+'a'.repeat(64),secret:'b'.repeat(64)};
 const pair=async overrides=>admin(path('openwa'),{pairing:JSON.stringify({...local,...overrides})});
 const saved=()=>db.prepare('SELECT * FROM crm_sdr_channels WHERE external_id=?').get(local.id);
 await pair({workspace:'outra'});
 assert.equal(saved(),undefined);
 await pair({gateway:'http://127.0.0.1'});
 assert.equal(saved(),undefined);
 await pair({});
 assert.equal(saved()?.connection_state,'connected');
 assert.ok(saved().secret.startsWith('local1.'));
 assert.ok(!JSON.stringify(saved()).includes(local.token)&&!JSON.stringify(saved()).includes(local.secret));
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
 connection='disconnected';
 assert.equal((await admin(path('canais/'+channel+'/verificar'),{})).status,303);
 assert.match((await admin(path('configuracao'))).html,/Sessão desconectada/);
 connection='ready';
 assert.equal((await admin(path('canais/'+channel+'/verificar'),{})).status,303);
 assert.match((await admin(path('configuracao'))).html,/Sessão conectada/);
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

 const kb='/admin/crm/kanban?workspace='+workspace+'&pipeline=moveis-planejados';
 assert.match((await other(kb+'&novo=1')).html,/Novo lead/);
 const created=await other('/admin/crm/kanban/novo?workspace='+workspace+'&pipeline=moveis-planejados',{
  name:'Lead Fictício Beta',company:'Empresa Dois',phone:'11999998111',source:'manual'
 });
 const betaLead=new URL(created.location,base).searchParams.get('lead');
 assert.ok(betaLead);
 assert.match((await other(created.location)).html,/Lead cadastrado/);
 assert.match((await other(kb+'&busca=ficticio')).html,/Lead Fictício Beta/);
 assert.equal((await other(kb+'&lead='+live.lead_id)).status,404);

 const legacyEmail='legacy@example.test';
 const legacyHash=db.prepare('SELECT password FROM users WHERE email=?').get('owner@example.test').password;
 db.prepare('INSERT INTO users VALUES(?,?,NULL)').run(legacyEmail,legacyHash);
 db.prepare("INSERT INTO crm_memberships VALUES ('am-consultoria',?,'admin',1)").run(legacyEmail);
 db.prepare("INSERT INTO jobs (id,project,kind,data) VALUES (?,NULL,'lead',?)").run('lead:'+betaLead,JSON.stringify({id:betaLead}));
 const legacy=browser();
 await legacy('/entrar');
 await legacy('/entrar',{email:legacyEmail,password:'Senha-local-90!'});
 const inbox=await legacy('/admin/solicitacoes');
 assert.equal(inbox.status,200);
 assert.doesNotMatch(inbox.html,/Lead Fictício Beta|11999998111/);
 assert.equal((await legacy('/admin/solicitacoes?id='+betaLead)).status,404);
 assert.equal((await legacy('/admin/solicitacoes/'+betaLead,{action:'start'})).status,404);

 const igStart=await other(path('instagram',workspace),{});
 const authUrl=new URL(igStart.location);
 assert.equal(authUrl.hostname,'www.instagram.com');
 assert.match(authUrl.searchParams.get('scope'),/instagram_business_manage_messages/);
 const callback=new URL(authUrl.searchParams.get('redirect_uri'));
 const callbackPath=callback.pathname+'?'+new URLSearchParams({state:authUrl.searchParams.get('state'),code:'test-code'});
 assert.equal((await other(callbackPath)).status,303);
 assert.equal((await other(callbackPath)).status,403);
 const verify=await fetch(base+'/webhooks/sdr/instagram?hub.mode=subscribe&hub.verify_token=instagram-webhook-test&hub.challenge=integration');
 assert.equal(await verify.text(),'integration');

 const payload=JSON.stringify({object:'instagram',entry:[{id:'8462751',messaging:[
  {sender:{id:'623123'},recipient:{id:'8462751'},timestamp:Date.now(),message:{mid:'instagram-in-1',text:'Pedido fictício por Instagram'}}
 ]}]});
 const signature='sha256='+createHmac('sha256','test-instagram-secret').update(payload).digest('hex');
 const postIg=key=>fetch(base+'/webhooks/sdr/instagram',{method:'POST',headers:{'Content-Type':'application/json','X-Hub-Signature-256':key},body:payload});
 assert.equal((await postIg('invalid')).status,401);
 assert.equal((await postIg(signature)).status,200);
 assert.equal((await postIg(signature)).status,200);
 const instagram=db.prepare("SELECT id FROM crm_sdr_channels WHERE platform='instagram' AND workspace_id=?").get(workspace);
 const incoming=db.prepare("SELECT lead_id,contact_id FROM crm_sdr_messages WHERE channel_id=? AND direction='in'").all(instagram.id);
 assert.equal(incoming.length,1);
 const igLead=incoming[0].lead_id;
 const replies=await other(path('lead/'+igLead+'/mensagem',workspace),{
  channel:instagram.id,recipient:incoming[0].contact_id,text:'Resposta fictícia',nonce:randomUUID(),confirm:'yes'
 });
 assert.match((await other(replies.location)).html,/Mensagem aceita/);
 assert.equal(db.prepare("SELECT provider_id FROM crm_sdr_messages WHERE channel_id=? AND direction='out'").get(instagram.id).provider_id,'instagram-test-out');
 const searchable=await other('/admin/crm/sdr?workspace='+workspace+'&canal=instagram&busca=instagram');
 assert.match(searchable.html,/Resposta fictícia/);
 assert.match(searchable.html,/caixa=1&amp;canal=instagram&amp;buscaCaixa=instagram/);
 assert.match((await other(kb+'&lead='+igLead+'&caixa=1&canal=instagram&buscaCaixa=instagram')).html,/Voltar à caixa/);
 assert.doesNotMatch((await admin('/admin/crm/sdr?workspace=am-consultoria&canal=instagram')).html,/Pedido fictício por Instagram/);
 db.exec('BEGIN');
 for(let i=0;i<101;i++){
  const id=randomUUID(),created=new Date().toISOString(),contact='fixture-'+i;
  db.prepare('INSERT INTO leads(id,data,created) VALUES(?,?,?)').run(id,JSON.stringify({
   name:i===0?'João do Histórico':'Contato '+i,phone:i===0?'(11) 98888-0022':''
  }),created);
  db.prepare(`INSERT INTO crm_lead_pipeline(workspace_id,lead_id,pipeline_id,stage_id,stage_since)
   VALUES (?,?,'moveis-planejados','new',?)`).run(workspace,id,created);
  db.prepare('INSERT INTO crm_sdr_state(workspace_id,lead_id) VALUES (?,?)').run(workspace,id);
  db.prepare(`INSERT INTO crm_sdr_contacts(workspace_id,channel_id,external_id,lead_id,last_inbound_at)
   VALUES (?,?,?,?,?)`).run(workspace,instagram.id,contact,id,Date.now());
  db.prepare(`INSERT INTO crm_sdr_messages(workspace_id,lead_id,channel_id,contact_id,provider_id,direction,body,occurred_at)
   VALUES (?,?,?,?,?,'in',?,?)`).run(workspace,id,instagram.id,contact,contact,'Conversa fictícia '+i,Date.now());
 }
 db.exec('COMMIT');
 const inboxPath='/admin/crm/sdr?workspace='+workspace+'&canal=instagram';
 const firstPage=await other(inboxPath);
 assert.match(firstPage.html,/Próxima página/);
 assert.doesNotMatch(firstPage.html,/João do Histórico/);
 assert.match((await other(inboxPath+'&pagina=3')).html,/João do Histórico/);
 assert.match((await other(inboxPath+'&busca=joao')).html,/João do Histórico/);
 assert.match((await other(inboxPath+'&busca=11988880022')).html,/João do Histórico/);
 settings.inside={distribution:'balanced',enabled:true,holidays:[],secondMinutes:120,thirdMinutes:90,greeting:'Bem-vindo!',segment:'',icp:''};
 settings.inside.agents=[{name:'Equipe',channel:'openwa',focus:'Vendas',greeting:'Boas-vindas ao canal!'}];
 settings.inside.video='1234567';
 settings.inside.rules=[
  {event:'silent',channel:'openwa',stage:'attending',minutes:90,action:'task',title:'Conferir resposta'},
  {event:'qualified',channel:'openwa',stage:'qualified',minutes:0,action:'alert',title:'Qualificação verificada'},
  {event:'lead',channel:'instagram',stage:'',minutes:0,action:'task',title:'Somente Instagram'}
 ];
 settings.questions[0].allowed=['cozinha'];
 const version=db.prepare("SELECT version FROM crm_sdr_settings WHERE workspace_id='am-consultoria'").get().version;
 await admin(path('salvar'),{settings:JSON.stringify(settings),stages:JSON.stringify(stages),version:String(version)});
 const message=text=>admin(path('demo'),{contact:'5511987654999',platform:'openwa',text});
 await message('Olá equipe');
 const target=db.prepare("SELECT lead_id FROM crm_sdr_messages WHERE body='Olá equipe'").get().lead_id;
 assert.match(db.prepare("SELECT body FROM crm_sdr_messages WHERE lead_id=? AND direction='out'").get(target).body,/Boas-vindas ao canal/);
 const pendingRules=()=>db.prepare("SELECT title FROM crm_sdr_tasks WHERE lead_id=? AND dedup_key LIKE 'rule:%' AND completed_at IS NULL").all(target);
 assert.deepEqual(pendingRules().map(t=>t.title),['Conferir resposta']);
 await message('ambiente: cozinha; cidade: Santos; fase: obra; prazo: dezembro');
 assert.equal(pendingRules().length,0);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM crm_lead_events WHERE lead_id=? AND json_extract(data,'$.note')='Qualificação verificada'").get(target).n,1);
 const calls=()=>db.prepare("SELECT * FROM crm_sdr_tasks WHERE lead_id=? AND dedup_key LIKE 'call:%' AND completed_at IS NULL").all(target);
 assert.equal(calls().length,1,logs);
 const task=String(calls()[0].id);
 db.prepare('UPDATE crm_sdr_tasks SET due_at=0 WHERE id=?').run(task);
 const result=()=>admin(path('lead/'+target+'/tarefa'),{task,outcome:'missed'});
 await result();
 await result();
 assert.equal(calls().length,1);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM crm_lead_events WHERE lead_id=? AND json_extract(data,'$.note') LIKE 'Vídeo não enviado%'").get(target).n,1);
 assert.match(calls()[0].title,/2\/3/);
 await message('Estou disponível');
 assert.equal(calls().length,0);
 const installed=await admin(path('empresa'),{company:'Serviços',email:'nova@example.test',model:'inside'});
 const tenant=new URL(installed.location,base).searchParams.get('workspace');
 assert.equal(db.prepare("SELECT COUNT(*) n FROM crm_pipeline_stages WHERE workspace_id=? AND pipeline_id='moveis-planejados'").get(tenant).n,12);
 const cfg=JSON.parse(db.prepare('SELECT data FROM crm_sdr_settings WHERE workspace_id=?').get(tenant).data);
 assert.equal(cfg.inside.thirdMinutes,null);
 assert.equal(cfg.auto,false);
 settings.inside.holidays=[-1,0,1].map(n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10));
 await admin(path('salvar'),{settings:JSON.stringify(settings),stages:JSON.stringify(stages),version:String(version+1)});
 await admin(path('demo'),{contact:'5511987654998',platform:'openwa',text:'Olá no feriado'});
 const holiday=db.prepare("SELECT lead_id FROM crm_sdr_messages WHERE body='Olá no feriado'").get().lead_id;
 assert.match(db.prepare("SELECT body FROM crm_sdr_messages WHERE direction='out' AND lead_id=?").get(holiday).body,/Equipe disponível/);
 assert.ok(db.prepare("SELECT due_at FROM crm_sdr_tasks WHERE lead_id=? AND dedup_key='opening'").get(holiday).due_at>Date.now());
 await admin(path('demo'),{contact:'5511987654997',platform:'openwa',text:'ambiente: cozinha; cidade: Recife; fase: obra; prazo: março'});
 const mql=db.prepare("SELECT lead_id FROM crm_sdr_messages WHERE body LIKE '%cidade: Recife%' AND direction='in'").get().lead_id;
 const pending=db.prepare("SELECT id,title FROM crm_sdr_tasks WHERE lead_id=? AND completed_at IS NULL");
 for(let n=1;n<=3;n++){
  const tasks=pending.all(mql);
  assert.equal(tasks.length,1);
  assert.ok(tasks[0].title.startsWith('Ligação '+n+'/3'));
  db.prepare('UPDATE crm_sdr_tasks SET due_at=0 WHERE id=?').run(tasks[0].id);
  await admin(path('lead/'+mql+'/tarefa'),{task:String(tasks[0].id),outcome:'missed'});
 }
 assert.equal(pending.all(mql).length,0);
 assert.match((await admin(path('indicadores'))).html,/Desempenho por vendedor/);
 settings.inside.mqlOnWin=true;
 settings.inside.thirdMinutes=null;
 settings.inside.thirdDays=4;
 settings.inside.rules=[{event:'qualified',channel:'',stage:'won',minutes:0,action:'alert',title:'Venda e MQL'}];
 settings.questions[0].allowed=[];
 await admin(path('salvar'),{settings:JSON.stringify(settings),stages:JSON.stringify(stages),version:String(version+2)});
 await admin(path('demo'),{contact:'5511987654996',platform:'openwa',text:'ambiente: sala; cidade: Curitiba; fase: obra; prazo: abril'});
 const sale=db.prepare("SELECT lead_id FROM crm_sdr_messages WHERE body LIKE '%cidade: Curitiba%' AND direction='in'").get().lead_id;
 const state=()=>db.prepare('SELECT qualified_at,stage_id,version FROM crm_sdr_state JOIN crm_lead_pipeline USING(workspace_id,lead_id) WHERE lead_id=?').get(sale);
 assert.equal(state().qualified_at,null);
 assert.match(pending.get(sale).title,/Ligação 1/);
 await admin(path('lead/'+sale+'/evento'),{event:'won',note:'Venda confirmada',final:'150',closed_on:new Date().toISOString().slice(0,10),version:String(state().version)});
 assert.equal(state().stage_id,'won');
 assert.ok(state().qualified_at);
 assert.equal(pending.all(sale).length,0);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM crm_lead_events WHERE lead_id=? AND json_extract(data,'$.note')='Venda e MQL'").get(sale).n,1);
});
