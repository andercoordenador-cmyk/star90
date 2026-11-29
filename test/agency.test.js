import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';

test('biblioteca fixa origem, delega no workspace e conclui automaticamente',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'star90-agency-'));
 process.env.DATABASE_PATH=join(dir,'test.sqlite');
 delete process.env.TURSO_DATABASE_URL;
 delete process.env.REQUIRE_TURSO;
 const {db,get,run}=await import('../db.js');
 const {initializeAgencyCatalog,enqueueAgencyTask,drainAgency}=await import('../agency-engine.js');
 t.after(async()=>{db.close();await rm(dir,{recursive:true,force:true});});
 const revision=initializeAgencyCatalog();
 assert.equal(initializeAgencyCatalog(),revision);
 assert.equal(get('SELECT COUNT(*) AS n FROM agency_catalog').n,11);
 const actor='gestor@example.test',agent='sales-pipeline-analyst';
 run('INSERT INTO users(email,password) VALUES (?,?)',actor,'fixture');
 run("INSERT INTO crm_workspaces(id,name) VALUES ('a','Empresa A'),('b','Empresa B')");
 run("INSERT INTO crm_memberships(workspace_id,user_email,role) VALUES ('a',?,'owner')",actor);
 run("INSERT INTO agency_workspace_agents VALUES ('a',?,?,1,?)",agent,revision,'Instruções da empresa A');
 delete process.env.AGENCY_GROQ_API_KEY;
 assert.equal(enqueueAgencyTask('a','1',agent,actor,'Priorize ações.'),'unavailable');
 process.env.AGENCY_GROQ_API_KEY='test-agency-key';
 assert.equal(enqueueAgencyTask('b','1',agent,actor,'Dados da empresa B'),'forbidden');
 assert.equal(enqueueAgencyTask('a','1','sales-discovery-coach',actor,'Priorize ações.'),'disabled');
 assert.equal(enqueueAgencyTask('a','1',agent,actor,'Priorize ações.'),'queued');
 assert.equal(enqueueAgencyTask('a','1',agent,actor,'Priorize ações.'),'duplicate');
 const mock=t.mock.method(globalThis,'fetch',async (url,options)=>{
  assert.equal(url,'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(options.headers.Authorization,'Bearer test-agency-key');
  const body=JSON.parse(options.body);
  assert.equal(body.model,'openai/gpt-oss-20b');
  assert.equal(body.tools,undefined);
  const {definition,workspaceInstructions,task}=JSON.parse(body.messages[1].content);
  assert.match(definition,/Pipeline Analyst/);
  assert.equal(workspaceInstructions,'Instruções da empresa A');
  assert.equal(task,'Priorize ações.');
  return Response.json({choices:[{message:{content:'Revise propostas com prazos vencidos.'}}],usage:{prompt_tokens:123,completion_tokens:12}});
 });
 await Promise.all([drainAgency(),drainAgency()]);
 assert.equal(mock.mock.callCount(),1);
 const result=get("SELECT status,result,input_tokens,output_tokens,revision FROM agency_tasks WHERE workspace_id='a' AND id='1'");
 assert.deepEqual({...result},{status:'done',result:'Revise propostas com prazos vencidos.',input_tokens:123,output_tokens:12,revision});
 const times=get("SELECT created_at,started_at,updated_at FROM agency_tasks WHERE workspace_id='a' AND id='1'");
 assert.ok(times.started_at>=times.created_at&&times.started_at<=times.updated_at);
 run(`INSERT INTO agency_tasks(workspace_id,id,agent_id,revision,actor,prompt,instructions,status,result,created_at,updated_at)
  VALUES ('a','legacy',?,?,?,'Teste','','review','Resultado anterior.',1,1)`,agent,revision,actor);
 db.exec(readFileSync(new URL('../migrations/023.sql',import.meta.url),'utf8'));
 assert.deepEqual({...get("SELECT status,result,reviewed_by FROM agency_tasks WHERE id='legacy'")},
  {status:'done',result:'Resultado anterior.',reviewed_by:null});
});

test('resultado de agente formata listas e tabelas e escapa HTML recebido',async()=>{
 const {renderAgencyResult}=await import('../agency-result-view.js');
 const html=renderAgencyResult([
  '## Revisão','1. **Confira** os dados','2. Defina a próxima ação','',
  '| Passo | Ação |','| --- | --- |','| 1 | **Confirme** a data<br>Registre no CRM |','',
  '<img src=x onerror=alert(1)>','```html','<script>exemplo</script>','```'
 ].join('\n'));
 assert.match(html,/<h3>Revisão<\/h3><|<h3>Revisão<\/h3>\n<ol/);
 assert.match(html,/<ol start="1"><li><strong>Confira<\/strong> os dados<\/li><li>Defina a próxima ação<\/li><\/ol>/);
 assert.match(html,/<th scope="col">Ação<\/th>.*<td><strong>Confirme<\/strong> a data<br>Registre no CRM<\/td>/s);
 assert.match(html,/&lt;img src=x onerror=alert\(1\)&gt;/);
 assert.match(html,/<pre><code>&lt;script&gt;exemplo&lt;\/script&gt;<\/code><\/pre>/);
 assert.doesNotMatch(html,/<(?:img|script)\b/);
});
