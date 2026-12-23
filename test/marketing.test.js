import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {randomUUID} from 'node:crypto';

process.env.DATABASE_PATH=':memory:';
delete process.env.TURSO_DATABASE_URL;
delete process.env.REQUIRE_TURSO;
process.env.AGENCY_GROQ_API_KEY='test';
const {run,get}=await import('../db.js');
const {roles,fields,save,decide,generate,brand}=await import('../marketing.js');
const {marketingRoutes}=await import('../marketing-routes.js');
const {form}=await import('../view.js');
const email='teste@example.test';
const a=['w','a',email],b=['w','b',email],other=['other','a',email];
const grants=JSON.stringify([a,b].map(([workspace,company])=>({workspace,company,email})));
process.env.MARKETING_ACCESS=grants;
run("INSERT INTO users(email,password) VALUES (?,'fixture')",email);
for(const w of ['w','other']){
 run('INSERT INTO crm_workspaces(id,name) VALUES (?,?)',w,w);
 run("INSERT INTO crm_memberships(workspace_id,user_email,role) VALUES (?,?,'owner')",w,email);
 for(const c of ['a','b'])run('INSERT INTO crm_companies(workspace_id,id,name) VALUES (?,?,?)',w,c,c);
}
const profile={...Object.fromEntries(Object.keys(fields).map(k=>[k,k])),team:['copy']};
const outputs=[{agent:'copy',journey:'Consideração',brief:'Criar legenda'},
 {attention:'<script>alert(1)</script>',interest:'Interesse',desire:'Desejo',action:'Agende'},
 {ok:true,feedback:'Bom'},{ok:true,feedback:'Revisado'}];
function mock(t,answers=outputs){
 const requests=[];
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  requests.push(JSON.parse(opts.body));
  const answer=answers[requests.length-1];
  return Response.json({choices:[{message:{content:JSON.stringify(answer)}}]});
 });
 return requests;
}
test('perfil versionado por marca e workspace, sem acesso implícito',()=>{
 assert.equal(Object.keys(roles).length,17);
 assert.equal(brand(other),undefined);
 assert.equal(save(other,0,profile),false);
 assert.equal(save(a,0,profile),true);
 assert.equal(save(a,0,profile),false);
 assert.equal(save(b,0,{...profile,memory:'SEGREDO-B'}),true);
});
test('CMO delega e revisa com contexto isolado, decisão única por versão',async t=>{
 const calls=mock(t),id=randomUUID();
 assert.equal(await generate(a,1,id,'Objetivo'),200);
 assert.equal(await generate(a,1,id,'Objetivo'),409);
 assert.equal(calls.length,4);
 for(const call of calls){
  assert.doesNotMatch(call.messages[1].content,/SEGREDO-B/);
  assert.equal(JSON.parse(call.messages[1].content).profile.memory,'memory');
 }
 assert.equal(decide(b,id,'approved','OK'),false);
 assert.equal(decide(a,id,'approved','OK'),true);
 assert.equal(decide(a,id,'rejected','Não'),false);
});
test('parecer negativo impede aprovação',async t=>{
 mock(t,[...outputs.slice(0,2),{ok:false,feedback:'Risco'},outputs[3]]);
 const id=randomUUID();
 await generate(a,1,id,'Campanha');
 assert.equal(get('SELECT status FROM marketing_drafts WHERE id=?',id).status,'blocked');
 assert.equal(decide(a,id,'approved','OK'),false);
});
test('troca de briefing invalida peça e resposta incompleta falha fechada',async t=>{
 mock(t);
 const id=randomUUID();
 await generate(a,1,id,'Campanha');
 save(a,1,profile);
 assert.equal(decide(a,id,'approved','OK'),false);
 assert.equal(await generate(a,2,randomUUID(),'Nova'),502);
});
test('revogação durante geração interrompe envio de contexto',async t=>{
 t.after(()=>{process.env.MARKETING_ACCESS=grants;});
 const provider=t.mock.method(globalThis,'fetch',async()=>{
  process.env.MARKETING_ACCESS='[]';
  return Response.json({choices:[{message:{content:JSON.stringify(outputs[0])}}]});
 });
 assert.equal(await generate(a,2,randomUUID(),'Teste'),502);
 assert.equal(provider.mock.callCount(),1);
});
test('rota exibe histórico escapado e recusa acesso cruzado',async t=>{
 const app=express();
 app.use((req,res,next)=>{
  req.user={email};req.crmWorkspace={id:req.query.workspace};
  res.locals.page=(_,body)=>res.send(body);
  res.locals.form=(action,body)=>form(action,body,'test');
  next();
 });
 marketingRoutes(app);
 const server=app.listen(0,'127.0.0.1');
 t.after(()=>server.close());
 await new Promise(r=>server.once('listening',r));
 const base=`http://127.0.0.1:${server.address().port}/admin/agentes/marketing?company=a&workspace=`;
 const html=await (await fetch(base+'w')).text();
 assert.match(html,/&lt;script&gt;/);
 assert.doesNotMatch(html,/SEGREDO-B|<script>/);
 assert.equal((await fetch(base+'other')).status,404);
});
test('diagnóstico de indisponibilidade não grava resposta sensível',async t=>{
 const id=randomUUID();
 t.mock.method(globalThis,'fetch',async()=>new Response('segredo-do-provedor',{status:429}));
 assert.equal(await generate(b,1,id,'Consulta'),502);
 const {usage}=get('SELECT usage FROM marketing_drafts WHERE id=?',id);
 assert.equal(JSON.parse(usage).failure,'Groq HTTP 429');
 assert.doesNotMatch(usage,/segredo-do-provedor/);
});
test('limite compartilhado pelo workspace inclui tentativas malsucedidas',async t=>{
 const calls=mock(t,[]);
 const count=get("SELECT COUNT(*) n FROM marketing_drafts WHERE workspace_id='w'").n;
 for(let i=count;i<10;i++)assert.equal(await generate(a,2,randomUUID(),'Teste'),502);
 assert.equal(await generate(b,1,randomUUID(),'Teste'),429);
 assert.equal(calls.length,10-count);
});
