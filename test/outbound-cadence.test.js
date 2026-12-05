import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {test} from 'node:test';

test('cadência envia no servidor, concilia incerteza e pausa ao receber resposta ou descadastro',async t=>{
 process.env.DATABASE_PATH=':memory:';
 process.env.OUTBOUND_RESEND_API_KEY='test-resend';
 process.env.OUTBOUND_RESEND_FROM='anderson@am.example';
 process.env.OUTBOUND_REPLY_DOMAIN='respostas.am.example';
 process.env.APP_URL='https://star90.example';
 delete process.env.OPENAI_API_KEY;
 const {get,run}=await import('../db.js');
 const {cadenceAction,cadenceFor,cadencePanel,cancelOutboundCadence,drainOutboundCadence,startCadence}=await import('../outbound-cadence.js');
 const {businessSlot}=await import('../outbound-cadence-time.js');
 const actor='admin@example.test';
 run('INSERT INTO users(email,password) VALUES (?,?)',actor,'test');
 run('INSERT INTO crm_workspaces(id,name) VALUES (?,?)','am-consultoria','AM Consultoria');
 const minute=60000;
 let clock=Date.parse('2026-12-07T13:00:00Z');
 const outgoing=new Map(),inbound=[],attempts=[];
 const failures=new Map();
 let inboxDown=false;
 let generated=0;
 const api=(data,status=200)=>Response.json(data,{status});
 t.mock.method(globalThis,'fetch',async(resource,options)=>{
  const url=new URL(resource);
  if(url.hostname==='api.openai.com'){
   const prompt=JSON.parse(options.body);
   assert.equal(prompt.store,false);
   assert.match(JSON.parse(prompt.input).mensagensConfirmadas[0],/conversar sobre diagnóstico/);
   generated++;
   return api({output:[{content:[{type:'output_text',text:'Retomo o convite para conversar sobre como a equipe acompanha suas propostas.'}]}]});
  }
  assert.equal(url.origin,'https://api.resend.com');
  assert.equal(options.headers.Authorization,'Bearer test-resend');
  if(url.pathname==='/emails/receiving'){
   if(inboxDown)return api({},503);
   return api({data:inbound.filter(item=>Date.parse(item.created_at)>=Date.parse(url.searchParams.get('start_date'))),has_more:false});
  }
  if(url.pathname.startsWith('/emails/receiving/'))return api(inbound.find(item=>item.id===url.pathname.split('/').at(-1)));
  if(url.pathname==='/emails'&&options.method==='GET')return api({data:[...outgoing.values()].reverse(),has_more:false});
  if(url.pathname.startsWith('/emails/'))return api(outgoing.get(url.pathname.split('/').at(-1)));
  assert.equal(options.method,'POST');
  const body=JSON.parse(options.body);
  const id=randomUUID();
  if(body.subject.startsWith('Verificação STAR 90')){
   inbound.push({id,to:body.to,from:body.from,subject:body.subject,created_at:new Date(clock).toISOString()});
   return api({id});
  }
  attempts.push({key:options.headers['Idempotency-Key'],recipient:body.to[0],body});
  const error=failures.get(body.to[0]);
  if(error===422)return api({},422);
  outgoing.set(id,{...body,id,last_event:'sent',created_at:new Date(clock).toISOString()});
  return error===503?api({},503):api({id});
 });
 const addLead=()=>{const id=randomUUID(),recipient='contato@'+id+'.example';
  run('INSERT INTO outbound_prospects(id,domain,company_key,data,day) VALUES (?,?,?,?,?)',id,id,id,JSON.stringify({name:'Empresa de teste',email:recipient}), '2026-12-07');
  return {id,recipient};
 };
 const start=lead=>startCadence(lead.id,{actor,mode:'email',revision:'0',draft:'Olá! Podemos conversar sobre diagnóstico comercial?',
  consent:'Solicitou receber informações por e-mail.',schedule:{first:2,second:5,hour:10}},()=>true,clock);
 const tick=async(at)=>{clock=at;await drainOutboundCadence(clock);};
 const sends=lead=>attempts.filter(item=>item.recipient===lead.recipient);
 const monday=clock;
 const first=addLead();
 assert.match(startCadence(first.id,{actor,mode:'email',revision:'0',draft:'Mensagem de teste',consent:'',schedule:{first:2,second:5,hour:10}},()=>true,clock),/autorização/);
 assert.match(start(first),/na fila/);
 assert.match(start(first),/já tem uma cadência/);
 await tick(monday);
 assert.equal(sends(first).length,0);
 await tick(monday+minute);
 assert.equal(sends(first).length,1);
 assert.match(sends(first)[0].body.text,/https:\/\/star90.example\/prospeccao\/descadastro\//);
 assert.equal(cadencePanel(first.id,clock).message.status,'accepted');
 await tick(monday+2*minute);
 assert.equal(cadenceFor(first.id).status,'active');
 assert.equal(cadenceFor(first.id).next_at,Date.parse('2026-12-09T13:00:00Z'));
 const fail=addLead();
 assert.match(start(fail),/na fila/);
 failures.set(fail.recipient,422);
 await tick(monday+3*minute);
 assert.equal(cadencePanel(fail.id,clock).message.status,'failed');
 const firstKey=sends(fail)[0].key;
 failures.delete(fail.recipient);
 assert.match(cadenceAction(fail.id,'repetir',actor,clock),/fila/);
 await tick(monday+4*minute);
 assert.notEqual(sends(fail)[1].key,firstKey);
 await tick(monday+5*minute);
 assert.equal(cadenceFor(fail.id).status,'active');
 const ambiguous=addLead();
 assert.match(start(ambiguous),/na fila/);
 failures.set(ambiguous.recipient,503);
 await tick(monday+6*minute);
 assert.equal(cadencePanel(ambiguous.id,clock).message.status,'uncertain');
 assert.match(cadenceAction(ambiguous.id,'repetir',actor,clock),/não está disponível/);
 // Simulate the durable lease left behind if the server stops after the provider accepts the POST.
 run("UPDATE outbound_cadence_messages SET status='sending' WHERE prospect_id=?",ambiguous.id);
 await tick(monday+8*minute);
 assert.equal(sends(ambiguous).length,1);
 assert.equal(cadenceFor(ambiguous.id).status,'active');

 const alias=sends(fail)[1].body.reply_to[0];
 inbound.push({id:randomUUID(),to:[alias],from:fail.recipient,subject:'Re: mensagem',text:'Podemos agendar uma conversa?',created_at:new Date(monday+9*minute).toISOString()});
 await tick(monday+9*minute);
 assert.equal(cadenceFor(fail.id).status,'replied');
 assert.match(cadencePanel(fail.id,clock).history.find(item=>item.kind==='reply').note,/agendar/);
 cancelOutboundCadence(ambiguous.id,ambiguous.recipient,clock);
 assert.equal(cadenceFor(ambiguous.id).status,'ended');
 assert.equal(cadenceFor(ambiguous.id).next_at,null);
 const duplicate=addLead();
 run('UPDATE outbound_prospects SET data=? WHERE id=?',JSON.stringify({name:'Mesmo contato',email:ambiguous.recipient}),duplicate.id);
 assert.match(start(duplicate),/bloqueado/);

 const wednesday=Date.parse('2026-12-09T13:00:00Z');
 inboxDown=true;
 await tick(wednesday);
 assert.equal(sends(first).length,1);
 assert.match(cadencePanel(first.id,clock).receivingError,/conferir as respostas/);
 inboxDown=false;
 process.env.OPENAI_API_KEY='simulated-ai-key';
 await tick(wednesday+minute);
 await tick(wednesday+2*minute);
 assert.equal(sends(first).length,2);
 assert.match(sends(first)[1].body.text,/Retomo o convite/);
 assert.equal(generated,1);
 assert.equal(sends(ambiguous).length,1);
 assert.equal(sends(fail).length,2);
 await tick(wednesday+3*minute);
 assert.equal(cadenceFor(first.id).next_at,Date.parse('2026-12-14T13:00:00Z'));
 assert.match(cadenceAction(first.id,'pausar',actor,clock),/pausada/);
 const TuesdayAfterPause=Date.parse('2026-12-15T16:00:00Z');
 assert.match(cadenceAction(first.id,'retomar',actor,TuesdayAfterPause),/retomada/);
 assert.equal(cadenceFor(first.id).next_at,Date.parse('2026-12-16T13:00:00Z'));
 assert.equal(businessSlot(Date.parse('2026-12-11T15:00:00Z'),2,10),Date.parse('2026-12-15T13:00:00Z'));
 assert.equal(get("SELECT count(*) AS total FROM outbound_contacts WHERE prospect_id=? AND outcome='sem_resposta'",first.id).total,2);
});
