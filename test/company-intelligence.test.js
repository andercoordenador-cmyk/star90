import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {DatabaseSync} from 'node:sqlite';
import PDFDocument from 'pdfkit';


test('extrai texto de PDF real e rejeita arquivos de outros formatos',async()=>{
 process.env.DATABASE_PATH=':memory:';
 process.env.TURSO_DATABASE_URL='';
 process.env.REQUIRE_TURSO='0';
 const {extractUpload}=await import('../company-intelligence-io.js');
 const pdf=new PDFDocument();
 const chunks=[];
 pdf.on('data',chunk=>chunks.push(chunk));
 const finished=new Promise(resolve=>pdf.on('end',resolve));
 pdf.text('Diagnostico com evidencias');
 pdf.end();
 await finished;
 assert.match(await extractUpload({name:'diagnostico.pdf',bytes:Buffer.concat(chunks)}),/Página 1\s+Diagnostico com evidencias/);
 await assert.rejects(extractUpload({name:'documento.pdf',bytes:Buffer.from('texto')}));
});

test('inteligência empresarial usa o CRM, registra evidências e isola as fichas',async t=>{
 const {mkdtemp,rm}=await import('node:fs/promises');
 const {join}=await import('node:path');
 const {tmpdir}=await import('node:os');
 const dir=await mkdtemp(join(tmpdir(),'star90-intelligence-'));
 const database=join(dir,'test.sqlite');
 const listener=createServer();
 await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));
 const port=listener.address().port;
 await new Promise(resolve=>listener.close(resolve));
 const child=spawn(process.execPath,['server.js'],{
  env:{...process.env,DEMO:'1',NODE_ENV:'test',PORT:String(port),DATABASE_PATH:database,REQUIRE_TURSO:'0',
   TURSO_DATABASE_URL:'',CRM_ENABLED:'1',COMPANY_INTELLIGENCE_AI:'0',ADMIN_EMAIL:'admin@example.test',
   ADMIN_PASSWORD:'Estrela-admin-90!',OPENAI_API_KEY:'',GROQ_PUBLIC_API_KEY:'',FATHOM_API_KEY:'',ASAAS_KEY:''},
  stdio:['ignore','pipe','pipe']
 });
 t.after(async()=>{
  if(child.exitCode===null&&child.signalCode===null){
   const exit=new Promise(resolve=>child.once('exit',resolve));
   child.kill();
   await exit;
  }
  await rm(dir,{recursive:true,force:true});
 });
 let logs='';
 child.stdout.on('data',value=>logs+=value);
 child.stderr.on('data',value=>logs+=value);
 for(let attempt=0;!logs.includes('disponível na porta');attempt++){
  assert.ok(attempt<100&&child.exitCode===null,logs);
  await new Promise(resolve=>setTimeout(resolve,50));
 }
 const base='http://127.0.0.1:'+port;
 function browser(){
  let cookie='',csrf='';
  return async (path,data)=>{
   const multipart=data instanceof FormData;
   if(multipart&&!data.has('_csrf'))data.set('_csrf',csrf);
   const response=await fetch(base+path,{
    redirect:'manual',method:data?'POST':'GET',headers:{cookie},
    body:multipart?data:data?new URLSearchParams({_csrf:csrf,...data}):undefined
   });
   cookie=response.headers.get('set-cookie')?.split(';')[0]||cookie;
   const bytes=Buffer.from(await response.arrayBuffer());
   const body=bytes.toString();
   csrf=body.match(/name="_csrf" value="([^"]+)"/)?.[1]||csrf;
   return {status:response.status,location:response.headers.get('location'),body,bytes};
  };
 }
 const admin=browser(),client=browser();
 await admin('/entrar');
 assert.equal((await admin('/entrar',{email:'admin@example.test',password:'Estrela-admin-90!'})).status,303);
 await client('/entrar');
 await client('/entrar',{email:'aurora@example.test',password:'Estrela-demo-90!'});
 const root='/admin/empresas/inteligencia';
 assert.equal((await browser()(root)).location,'/entrar');
 assert.equal((await client(root)).status,403);
 assert.match((await admin(root)).body,/Aurora Equipamentos/);
 const record={name:'Árvore Consultoria',segment:'Serviços',classification:'historical',entrepreneur:'Marina Exemplo',reference:'Autorização fictícia'};
 const created=await admin(root+'/nova',record);
 assert.equal(created.status,303);
 assert.match(created.location,new RegExp('^'+root+'/[a-f0-9-]+$'));
 const company=created.location;
 assert.equal((await admin(root+'/nova',{...record,name:'Arvore Consultoria'})).location,root+'/nova');
 assert.match((await admin(root+'?q=marina+exemplo&classification=historical')).body,/Árvore Consultoria/);
 assert.match((await admin(company)).body,/Projeto histórico autorizado/);
 const crmDb=new DatabaseSync(database,{readOnly:true});
 t.after(()=>crmDb.close());
 assert.equal(crmDb.prepare('SELECT project_id FROM crm_companies WHERE id=?').get(company.split('/').at(-1)).project_id,null);
 assert.equal((await admin(company+'/perfil',{...record,city:'Recife'})).status,303);
 assert.match((await admin(company)).body,/Recife/);
 const sourceData={kind:'meeting',date:'2026-12-01',title:'Reunião inicial',reference:'Projeto autorizado',authorization:'Aprovação fictícia'};
 const upload=new FormData();
 for(const [key,value] of Object.entries(sourceData))upload.set(key,value);
 upload.set('file',new Blob(['Conteúdo autorizado e isolado.']),'historico.txt');
 assert.equal((await admin(company+'/importar',upload)).status,303);
 const sourceId=crmDb.prepare('SELECT id FROM company_sources').get().id;
 const sourceUrl='/fontes/'+sourceId;
 assert.match((await admin(company+sourceUrl)).body,/Conteúdo autorizado e isolado/);
 assert.equal((await admin(root+'/aurora'+sourceUrl)).status,404);
 const badUpload=new FormData();
 badUpload.set('_csrf','inválido');
 badUpload.set('file',new Blob(['Não importar']),'historico.txt');
 assert.equal((await admin(company+'/importar',badUpload)).status,403);
 await admin(company+'/avaliar',{pillar:'strategy',check1:'yes',check2:'yes',check3:'no',check4:'yes',source:sourceId,justification:'Três critérios comprovados.'});
 assert.match((await admin(company)).body,/Estratégia e gestão · 75\/100/);
 await admin(company+'/indicador',{name:'Faturamento',unit:'BRL',period:'2026-12-01',value:'2100,50',source:sourceId});
 assert.match((await admin(company)).body,/2100.5 BRL/);
 await admin(company+'/plano',{start:'2026-12-01'});
 await admin(company+'/plano',{start:'2026-12-01'});
 const actions=crmDb.prepare('SELECT * FROM company_actions ORDER BY phase LIMIT 10').all();
 assert.equal(actions.length,6);
 const action=actions[0];
 const complete={title:action.title,due:action.due_on,responsible:'Consultor Teste',priority:action.priority,metric:action.metric,expected:action.expected,status:'done'};
 await admin(company+'/acoes/'+action.id,complete);
 assert.equal(crmDb.prepare('SELECT status FROM company_actions WHERE id=?').get(action.id).status,'pending');
 await admin(company+'/acoes/'+action.id,{...complete,evidence:sourceId});
 assert.equal(crmDb.prepare('SELECT status FROM company_actions WHERE id=?').get(action.id).status,'done');
 await admin(root+'/biblioteca',{segment:'Serviços',kind:'Indicador',title:'Conversão',summary:'Medir por etapa',evidence:'Registro desidentificado',authorization:'Aprovação fictícia',reviewed:'on'});
 assert.match((await admin(company)).body,/Medir por etapa/);
 assert.match((await admin(company+'/perguntar',{question:'Qual foi a última reunião?',authorization:'Aprovação fictícia'})).body,/Assistente indisponível/);
 assert.match((await admin(company+'/relatorio')).bytes.subarray(0,5).toString(),/%PDF-/);
 assert.match((await admin(root)).body,/Projetos ativos.*Ações em aberto/s);
});

test('assistente filtra fontes e aceita apenas referências presentes no contexto',async t=>{
 process.env.DATABASE_PATH=':memory:';
 process.env.TURSO_DATABASE_URL='';
 process.env.REQUIRE_TURSO='0';
 process.env.COMPANY_INTELLIGENCE_AI='1';
 process.env.OPENAI_API_KEY='test-only';
 const {run}=await import('../db.js');
 const {saveSource}=await import('../company-intelligence-model.js');
 const {answerQuestion}=await import('../company-intelligence-io.js');
 run("INSERT INTO crm_workspaces(id,name) VALUES ('test-intelligence','Teste')");
 run("INSERT INTO crm_companies(workspace_id,id,name) VALUES ('test-intelligence','sample','Exemplo'),('test-intelligence','other','Outra')");
 const scope=['test-intelligence','sample'];
 const common={kind:'meeting',date:'2026-12-02',reference:'Origem de teste',authorization:'Autorização fictícia'};
 saveSource(scope,'teste',{...common,title:'Reunião de diagnóstico',content:'Decisão validada',aiAllowed:'on'});
 saveSource(scope,'teste',{...common,title:'Fonte interna',content:'Somente ficha'});
 saveSource(['test-intelligence','other'],'teste',{...common,title:'Outra empresa',content:'Conteúdo de outra empresa',aiAllowed:'on'});
 const fetchMock=t.mock.method(globalThis,'fetch',async (url,request)=>{
  assert.equal(url,'https://api.openai.com/v1/responses');
  const payload=JSON.parse(request.body);
  assert.equal(payload.store,false);
  const context=JSON.parse(payload.input);
  assert.equal(context.evidence.length,1);
  assert.equal(context.evidence[0].title,'Reunião de diagnóstico');
  const text=JSON.stringify({
   facts:[{text:'Decisão validada',references:['1']},{text:'Referência inexistente',references:['99']}],
   hypotheses:[{text:'Contexto insuficiente',references:[]}],
   recommendations:[{text:'Verificar execução',references:['1']}]
  });
  return Response.json({output:[{content:[{type:'output_text',text}]}]});
 });
 const result=await answerQuestion(scope,'Qual foi a última reunião?','Autorização de teste','teste');
 assert.equal(fetchMock.mock.callCount(),1);
 assert.equal(result.answer.facts.length,1);
 assert.equal(result.answer.hypotheses.length,0);
 assert.equal(result.answer.recommendations[0].text,'Verificar execução');
});
