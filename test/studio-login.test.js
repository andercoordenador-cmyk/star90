import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';

for(const enabled of [false,true])test(enabled?'Campanha com CRM, CSRF e atribuição real':'Estúdio com sessão real, CSRF, briefing e aprovação',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'star90-crm-off-'));
 const socket=createServer();
 await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));
 const {port}=socket.address();
 await new Promise(resolve=>socket.close(resolve));
 const base='http://127.0.0.1:'+port;
 const child=spawn(process.execPath,['server.js'],{env:{...process.env,MARKETING_ACCESS:JSON.stringify([{workspace:'am-consultoria',company:'marca',email:'admin@example.test'}]),CRM_ENABLED:enabled?'1':'',MARKETING_CAPTURE:'1',MARKETING_PAUSED:'0',SDR_DEMO:'1',
  PORT:String(port),HOST:'127.0.0.1',NODE_ENV:'test',DATABASE_PATH:join(dir,'test.sqlite'),
  TURSO_DATABASE_URL:'',REQUIRE_TURSO:'0',APP_URL:base,SESSION_SECRET:'teste-crm-desativado',
  ADMIN_EMAIL:'admin@example.test',ADMIN_PASSWORD:'Star90-audit-preview!',OPENAI_API_KEY:'',
  AGENCY_GROQ_API_KEY:'',META_WHATSAPP_VERIFY_TOKEN:'fixture'},stdio:['ignore','pipe','pipe']});
 let logs='';
 child.stdout.on('data',chunk=>logs+=chunk);
 child.stderr.on('data',chunk=>logs+=chunk);
 t.after(async()=>{
  if(child.exitCode===null&&child.signalCode===null){
   const exited=new Promise(resolve=>child.once('exit',resolve));
   child.kill();
   await exited;
  }
  await rm(dir,{recursive:true,force:true});
 });
 for(let i=0;!logs.includes('disponível na porta');i++){
  assert.ok(i<100&&child.exitCode===null,logs);
  await new Promise(resolve=>setTimeout(resolve,50));
 }
 let cookie='',csrf='';
 async function visit(path,data){
  const response=await fetch(base+path,{
   redirect:'manual',headers:{cookie},
   ...(data?{method:'POST',body:new URLSearchParams({_csrf:csrf,...data})}:{})
  });
  cookie=response.headers.get('set-cookie')?.split(';')[0]||cookie;
  const html=await response.text();
  csrf=html.match(/name="_csrf" value="([^"]+)"/)?.[1]||csrf;
  return {status:response.status,path:response.headers.get('location'),html};
 }
 if(!enabled)for(const path of ['/demonstracao-crm','/admin/crm','/admin/crm/kanban','/admin/crm/sdr','/webhooks/sdr/whatsapp?hub.mode=subscribe&hub.verify_token=fixture&hub.challenge=ok']){
  assert.equal((await visit(path)).status,404,path);
 }
 assert.equal((await visit('/admin/agentes')).path,'/entrar');
 await visit('/entrar');
 assert.equal((await visit('/entrar',{email:'admin@example.test',password:'Star90-audit-preview!'})).path,'/admin');
 const dashboard=await visit('/admin');
 assert.equal(dashboard.status,200);
 const {DatabaseSync}=await import('node:sqlite');
 const db=new DatabaseSync(join(dir,'test.sqlite'));
 db.exec("INSERT INTO crm_companies(workspace_id,id,name) VALUES ('am-consultoria','marca','Horizonte')");
 db.close();
 const page='/admin/agentes/marketing',qs='?workspace=am-consultoria&company=marca';
 const {html}=await visit(page+qs);
 assert.match(html,/Agência de Marketing IA/);
 assert.equal((await visit(page+qs,{action:'save',version:'0',team:'copy',audience:'Empresa',segment:'Consultoria',offerings:'Serviço',goals:'Vendas',pains:'',position:'',identity:'',tone:'',competitors:'',budget:'',memory:''})).status,303);
 const path=page+'/estudio'+qs;
 assert.match((await visit(path)).html,/Composição AIDA/);
 const body={operation:'create',version:1,rights:'yes',brand:'Horizonte',campaign:'Promocional',base:'#003300',accent:'#abcdef',link:'',attention:'Teste',interest:'Olá',desire:'Objetivo',action:'Visite'};
 assert.equal((await visit(path,{...body,_csrf:'erro'})).status,403);
 const created=await visit(path,body);
 assert.equal(created.status,303);
 assert.match((await visit(created.path)).html,/Visite/);
 const id=new URL(created.path,base).searchParams.get('id');
 assert.equal((await visit(path,{operation:'approved',id})).status,303);
 assert.match((await visit(created.path)).html,/Renderizar Reel/);
 const performance=page+'/performance'+qs;
 assert.match((await visit(performance)).html,/Desempenho orgânico/);
 assert.equal((await visit(performance,{operation:'on',_csrf:'inválido'})).status,403);
 const executive=page+"/executivo"+qs;
 const overview=await visit(executive);
 assert.equal(overview.status,200);
 assert.match(overview.html,/Plano de ação automático/);
 assert.equal((await visit(executive+"&days=13")).status,400);
 assert.equal((await visit(executive.replace("marca","outra"))).status,404);
 if(!enabled)assert.match(overview.html,/CRM desativado/);
 const commercial=page+'/comercial'+qs;
 if(enabled){
  assert.match((await visit(commercial)).html,/Nova campanha/);
  const campaign={operation:'create',piece:id,pipeline:'sales',title:'Junho',source:'Instagram',medium:'social',privacy:'https://example.test',spend:'75,20'};
  assert.equal((await visit(commercial,campaign)).status,303);
  const link=(await visit(commercial)).html.match(/href="(\/campanha\/[a-f0-9-]+)/)?.[1];
  assert.ok(link,logs);
  assert.equal((await visit(commercial.replace('marca','outra'))).status,404);
  const admin=[cookie,csrf];
  cookie=csrf='';
  assert.match((await visit(link)).html,/Horizonte/);
  const contact={name:'Teste',email:'lead@example.test',website:'',consent:'yes'};
  assert.equal((await visit(link,{...contact,_csrf:'erro'})).status,403);
  assert.equal((await visit(link,{...contact,consent:''})).status,400);
  assert.equal((await visit(link,contact)).status,200);
  assert.equal((await visit(link,{...contact,email:'LEAD@example.test'})).status,200);
  [cookie,csrf]=admin;
  assert.match((await visit(performance)).html,/<dt>Leads<\/dt><dd>1<\/dd>/);
  assert.match((await visit(executive)).html,/Junho/);
  assert.match((await visit(commercial)).html,/Abrir lead no Kanban/);
  await visit(commercial,{operation:'stop',id:link.split('/').pop()});
  assert.equal((await visit(link)).status,404);
  return;
 }
 assert.equal((await visit(commercial)).status,404);
 const calendar=page+'/calendario'+qs;
 const screen=await visit(calendar+'&piece='+id);
 assert.equal(screen.status,200);
 assert.ok(screen.html.includes('value="'+id+'" selected'));
 const when=screen.html.match(/name="when" required value="([^"]+)"/)[1];
 const slot={operation:'schedule',mode:'manual',piece:id,format:'post',sensitive:'no',ai:'no',when};
 assert.equal((await visit(calendar,{...slot,_csrf:'inválido'})).status,403);
 assert.equal((await visit(calendar,slot)).status,303);
 assert.match((await visit(calendar)).html,/Lembrete manual/);
 assert.equal((await visit(calendar,{operation:'pause'})).status,303);
 assert.match((await visit(calendar)).html,/Retomar automações desta empresa/);
});
