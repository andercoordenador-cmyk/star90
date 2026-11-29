import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('agendador deduplica pautas, lembretes e devolutivas e respeita a pausa',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'star90-worker-'));
 process.env.DATABASE_PATH=join(dir,'worker.sqlite');
 delete process.env.SMTP_URL;
 delete process.env.BREVO_API_KEY;
 delete process.env.TURSO_DATABASE_URL;
 delete process.env.REQUIRE_TURSO;
 const {db,run,get,save,tx,enqueue}=await import('../db.js');
 const {tick}=await import('../worker.js');
 const {today,milestone}=await import('../method.js');
 t.after(async()=>{db.close();await rm(dir,{recursive:true,force:true});});
 const date=today();
 const start=milestone(date,-31);
 run('INSERT INTO projects(id,name,start) VALUES(?,?,?)','active','Ativo',start);
 run('INSERT INTO projects(id,name,start,paused) VALUES(?,?,?,1)','paused','Pausado',start);
 tx(()=>save('active','sheet4','revisao',{values:[date,'Gestor','Indicador'],actions:[{code:'T-01',due:date,action:'Revisar escopo',owner:'Gestor',done:false}]},'teste'));
 await tick();
 await tick();
 assert.equal(get("SELECT count(*) AS n FROM jobs WHERE project='active'").n,3);
 assert.equal(get("SELECT count(*) AS n FROM jobs WHERE project='paused'").n,0);
 assert.equal(get("SELECT count(*) AS n FROM jobs WHERE status='done'").n,3);
 assert.equal(get("SELECT count(*) AS n FROM records WHERE kind='weeklyDraft'").n,1);
 assert.equal(get("SELECT count(*) AS n FROM records WHERE kind='milestoneDraft'").n,1);
 assert.equal(get("SELECT count(*) AS n FROM records WHERE kind='milestone'").n,0);

 process.env.GROQ_PUBLIC_API_KEY='test-key';
 const requests=[];
 const mocked=t.mock.method(globalThis,'fetch',async (url,options)=>{
  const body=JSON.parse(options.body);
  requests.push({url,data:JSON.parse(body.messages[1].content)});
  return Response.json({choices:[{message:{content:JSON.stringify({
   interest:'diagnostico',summary:'Propostas sem responsável',draft:'Olá! Como vocês distribuem as propostas hoje?'
  })}}]});
 });
 run('INSERT INTO leads(id,data) VALUES(?,?)','teste',JSON.stringify({
  name:'Pessoa',email:'pessoa@example.test',phone:'11912345678',company:'Empresa',challenge:'Propostas sem responsável'
 }));
 enqueue('lead-ai:teste',null,'leadAi',{id:'teste'});
 await tick();
 await tick();
 assert.equal(mocked.mock.callCount(),1);
 assert.deepEqual(requests,[{url:'https://api.groq.com/openai/v1/chat/completions',data:{
  challenge:'Propostas sem responsável',form:'Solicitação de diagnóstico comercial'
 }}]);
 const job=get("SELECT status,data FROM jobs WHERE id='lead-ai:teste'");
 assert.equal(job.status,'done');
 assert.deepEqual(JSON.parse(job.data),{
  interest:'Diagnóstico comercial',summary:'Propostas sem responsável',draft:'Olá! Como vocês distribuem as propostas hoje?'
 });
});
