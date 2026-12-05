import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

test('suporte ITFlow cria uma vez, sincroniza a situação e reconcilia falhas sem misturar empresas',async t=>{
 process.env.DATABASE_PATH=':memory:';
 delete process.env.TURSO_DATABASE_URL;
 delete process.env.REQUIRE_TURSO;
 delete process.env.SMTP_URL;
 delete process.env.BREVO_API_KEY;
 const {db,run,get,tx}=await import('../db.js');
 const {queueITFlowSupport,linkITFlowSupport,itflowEnabledFor}=await import('../itflow-support.js');
 const {updateSupportRequest}=await import('../support.js');
 const {tick}=await import('../worker.js');
 t.after(()=>db.close());

 process.env.ITFLOW_BASE_URL='https://itflow.example.test/portal/';
 process.env.ITFLOW_API_KEY='test-key';
 process.env.ITFLOW_CLIENT_MAP='{"acme":21,"other":22}';
 for(const id of ['acme','other','local'])run('INSERT INTO projects(id,name) VALUES(?,?)',id,id);
 const submit=project=>{
  const id=randomUUID();
  tx(()=>{
   run('INSERT INTO support_requests(id,project,email,subject,description) VALUES(?,?,?,?,?)',
    id,project,'private@example.test','Solicitação de teste','Descrição <b>literal</b>');
   queueITFlowSupport(id,project);
  });
  return id;
 };
 const linked=submit('acme');
 const unsent=submit('local');
 assert.equal(itflowEnabledFor('local'),false);
 assert.equal(updateSupportRequest(unsent,'handling'),1);
 assert.equal(updateSupportRequest(linked,'handling'),0);
 const state=id=>get('SELECT state,ticket_id,reference,check_failed FROM support_itflow WHERE request_id=?',id);
 const status=id=>get('SELECT status FROM support_requests WHERE id=?',id).status;
 const readAgain=id=>run('UPDATE support_itflow SET next_check=0 WHERE request_id=?',id);

 let posts=0;
 let remoteStatus=2;
 let currentClient=21;
 let currentReference='STAR90-'+linked;
 let failure='none';
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  const u=new URL(url);
  assert.equal(u.origin,'https://itflow.example.test');
  assert.equal(options.headers['X-API-Key'],'test-key');
  assert.equal(options.redirect,'error');
  assert.equal(u.searchParams.has('api_key'),false);
  if(options.method==='POST'){
   posts++;
   assert.equal(u.pathname,'/portal/api/v1/tickets/create.php');
   const body=JSON.parse(options.body);
   assert.equal(body.client_id,21);
   assert.equal(body.ticket_details,'Descrição &lt;b&gt;literal&lt;/b&gt;');
   assert.equal(body.ticket_notify,0);
   assert.equal(body.ticket_billable,0);
   assert.equal('email' in body,false);
   assert.match(body.ticket_vendor_ticket_number,/^STAR90-[\da-f-]{36}$/);
   if(failure==='unknown')throw Error('connection lost');
   return Response.json({success:'True',ticket_reference:'AM-14',data:[{insert_id:14}]});
  }
  assert.equal(u.pathname,'/portal/api/v1/tickets/read.php');
  assert.equal(u.searchParams.get('client_id'),'21');
  if(failure==='read')return new Response('',{status:503});
  const ticketId=u.searchParams.get('ticket_id');
  return Response.json({success:'True',data:[{
   ticket_id:ticketId,ticket_client_id:currentClient,ticket_status:remoteStatus,
   ticket_vendor_ticket_number:currentReference,ticket_prefix:'AM-',ticket_number:ticketId
  }]});
 });

 await Promise.all([tick(),tick()]);
 assert.equal(posts,1);
 assert.equal(state(linked).state,'linked');
 assert.equal(state(linked).reference,'AM-14');
 assert.equal(status(linked),'handling');
 assert.equal(updateSupportRequest(linked,'done'),0);
 assert.equal(state(unsent),undefined);
 remoteStatus=4;
 readAgain(linked);
 await tick();
 assert.equal(status(linked),'done');
 failure='read';
 readAgain(linked);
 await tick();
 assert.equal(state(linked).check_failed,1);
 assert.equal(status(linked),'done');
 failure='none';
 remoteStatus=2;
 readAgain(linked);
 await tick();
 assert.equal(status(linked),'handling');
 assert.equal(state(linked).check_failed,0);

 const uncertain=submit('acme');
 failure='unknown';
 await tick();
 await tick();
 assert.equal(posts,2);
 assert.equal(state(uncertain).state,'review');
 // A ticket from another client, or with another external reference, cannot be attached.
 currentClient=22;
 assert.equal(await linkITFlowSupport(uncertain,'15'),false);
 currentClient=21;
 assert.equal(await linkITFlowSupport(uncertain,'15'),false);
 currentReference='STAR90-'+uncertain;
 remoteStatus=5;
 assert.equal(await linkITFlowSupport(uncertain,'15'),'done');
 assert.equal(status(uncertain),'done');
 assert.equal(state(uncertain).ticket_id,15);

 const queued=submit('acme');
 process.env.ITFLOW_CLIENT_MAP='{"acme":99}';
 failure='none';
 await tick();
 assert.equal(posts,2);
 assert.equal(state(queued).state,'queued');
});
