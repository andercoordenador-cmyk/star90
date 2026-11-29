import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';

test('instalação padrão retira CRM e SDR e preserva o portal e a Biblioteca de Agentes',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'star90-crm-off-'));
 const socket=createServer();
 await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));
 const {port}=socket.address();
 await new Promise(resolve=>socket.close(resolve));
 const base='http://127.0.0.1:'+port;
 const child=spawn(process.execPath,['server.js'],{env:{...process.env,CRM_ENABLED:'',SDR_DEMO:'1',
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
 for(const path of ['/demonstracao-crm','/admin/crm','/admin/crm/kanban','/admin/crm/sdr','/webhooks/sdr/whatsapp?hub.mode=subscribe&hub.verify_token=fixture&hub.challenge=ok']){
  assert.equal((await visit(path)).status,404,path);
 }
 assert.equal((await visit('/admin/agentes')).path,'/entrar');
 await visit('/entrar');
 assert.equal((await visit('/entrar',{email:'admin@example.test',password:'Star90-audit-preview!'})).path,'/admin');
 const dashboard=await visit('/admin');
 assert.equal(dashboard.status,200);
 assert.doesNotMatch(dashboard.html,/href="\/admin\/crm/);
 assert.match(dashboard.html,/href="\/admin\/agentes"/);
 assert.equal((await visit('/admin/crm/kanban')).status,404);
 assert.equal((await visit('/admin/financeiro')).status,200);
 assert.equal((await visit('/admin/solicitacoes')).status,200);
 assert.match((await visit('/admin/agentes')).html,/Equipe digital STAR.*Analista de Funil Comercial/s);
 assert.equal((await visit('/admin/crm/agentes/catalogo/sales-pipeline-analyst?workspace=am-consultoria')).path,
  '/admin/agentes/catalogo/sales-pipeline-analyst?workspace=am-consultoria');
});
