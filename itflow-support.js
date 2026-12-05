import {all,get,run,tx} from './db.js';
import {esc} from './view.js';

const minute=60_000;
const requestTimeout=5000;
const leaseTime=2*minute;
const externalReference=id=>'STAR90-'+id;
const positiveId=value=>/^\d+$/.test(String(value))&&Number.isSafeInteger(Number(value))&&Number(value)>0?Number(value):null;

function config(){
 const apiKey=process.env.ITFLOW_API_KEY?.trim();
 const address=process.env.ITFLOW_BASE_URL?.trim();
 if(!address||!apiKey)return null;
 try{
  const url=new URL(address);
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)return null;
  const mapping=JSON.parse(process.env.ITFLOW_CLIENT_MAP||'{}');
  if(!mapping||typeof mapping!=='object'||Array.isArray(mapping))return null;
  const clients=new Map(Object.entries(mapping).map(([project,value])=>[project,positiveId(value)]));
  if(!clients.size||[...clients.values()].some(id=>!id)||new Set(clients.values()).size!==clients.size)return null;
  return {apiKey,baseUrl:url.href.replace(/\/+$/,''),clients};
 }catch{return null;}
}

export const itflowEnabledFor=project=>Boolean(config()?.clients.has(project));

// Call in the same transaction that creates the portal request.
export function queueITFlowSupport(id,project){
 const settings=config();
 const clientId=settings?.clients.get(project);
 if(clientId)run("INSERT INTO support_itflow(request_id,base_url,client_id,state) VALUES(?,?,?,'queued')",id,settings.baseUrl,clientId);
}

async function request(settings,endpoint,body){
 const response=await fetch(settings.baseUrl+'/api/v1/tickets/'+endpoint,{
  method:body?'POST':'GET',
  headers:{'X-API-Key':settings.apiKey,'Accept':'application/json',...(body?{'Content-Type':'application/json'}:{})},
  body:body?JSON.stringify(body):undefined,
  redirect:'error',
  signal:AbortSignal.timeout(requestTimeout)
 });
 if(!response.ok)throw Error('Resposta inválida do ITFlow');
 const result=await response.json();
 if(result?.success!==true&&result?.success!=='True')throw Error('Operação recusada pelo ITFlow');
 return result;
}

const referenceFor=(result,id)=>{
 const label=result?.ticket_reference;
 return typeof label==='string'&&label.trim()?label.trim().slice(0,100):String(id);
};
function statusOf(value){
 const id=positiveId(value);
 if(!id)throw Error('Situação de chamado inválida');
 if(id===1)return 'pending';
 if(id===4||id===5)return 'done';
 return 'handling';
}

async function readTicket(settings,row,ticketId){
 const result=await request(settings,'read.php?'+new URLSearchParams({ticket_id:String(ticketId),client_id:String(row.client_id)}));
 const ticket=result.data?.[0];
 if(positiveId(ticket?.ticket_id)!==ticketId||positiveId(ticket?.ticket_client_id)!==row.client_id)
  throw Error('Chamado fora do vínculo configurado');
 return ticket;
}
function syncStatus(row,status){
 run('UPDATE support_requests SET status=? WHERE id=? AND status<>?',status,row.request_id,status);
}

async function createTicket(settings,row){
 if(!run("UPDATE support_itflow SET state='creating',next_check=? WHERE request_id=? AND state='queued'",Date.now()+leaseTime,row.request_id).changes)return;
 try{
  const created=await request(settings,'create.php',{
   client_id:row.client_id,
   ticket_subject:row.subject,
   ticket_details:esc(row.description).replace(/\r?\n/g,'<br>'),
   ticket_vendor_ticket_number:externalReference(row.request_id),
   ticket_notify:0,
   ticket_billable:0
  });
  const ticketId=positiveId(created.data?.[0]?.insert_id);
  if(!ticketId)throw Error('Criação sem número de chamado');
  run("UPDATE support_itflow SET state='linked',ticket_id=?,reference=?,next_check=0 WHERE request_id=? AND state='creating'",
   ticketId,referenceFor(created,ticketId),row.request_id);
 }catch{
  // A timed-out POST may already have created the ticket. Reconcile by reference.
  run("UPDATE support_itflow SET state='review' WHERE request_id=? AND state='creating'",row.request_id);
 }
}

async function refreshTicket(settings,row){
 const lease=Date.now()+leaseTime;
 if(!run("UPDATE support_itflow SET next_check=? WHERE request_id=? AND state='linked' AND next_check=?",lease,row.request_id,row.next_check).changes)return;
 try{
  const ticket=await readTicket(settings,row,row.ticket_id);
  const status=statusOf(ticket.ticket_status);
  tx(()=>{
   const now=Date.now();
   if(run(`UPDATE support_itflow SET checked_at=?,next_check=?,check_failed=0
   WHERE request_id=? AND state='linked' AND next_check=?`,now,now+(status==='done'?60*minute:2*minute),row.request_id,lease).changes){
    syncStatus(row,status);
   }
  });
 }catch{
  run('UPDATE support_itflow SET check_failed=1,next_check=? WHERE request_id=? AND next_check=?',Date.now()+5*minute,row.request_id,lease);
 }
}

export async function syncITFlowSupport(){
 const settings=config();
 if(!settings)return;
 const mapping=JSON.stringify(Object.fromEntries(settings.clients));
 const candidates=(state,limit)=>all(`SELECT i.*,s.subject,s.description FROM support_itflow i
   JOIN support_requests s ON s.id=i.request_id
   JOIN json_each(?) map ON map.key=s.project AND map.value=i.client_id
   WHERE i.base_url=? AND i.state=? AND i.next_check<=?
   ORDER BY i.next_check,s.created,s.id LIMIT ?`,mapping,settings.baseUrl,state,Date.now(),limit);
 run("UPDATE support_itflow SET state='review' WHERE state='creating' AND next_check<=?",Date.now());
 for(const row of candidates('queued',3))await createTicket(settings,row);
 for(const row of candidates('linked',5))await refreshTicket(settings,row);
}

// Used only by an administrator when reconciling an uncertain creation.
export async function linkITFlowSupport(id,value){
 const settings=config();
 const ticketId=positiveId(value);
 if(!settings||!ticketId)return false;
 const row=get(`SELECT i.*,s.project FROM support_itflow i JOIN support_requests s ON s.id=i.request_id
  WHERE i.request_id=? AND i.state='review'`,id);
 if(!row||row.base_url!==settings.baseUrl||settings.clients.get(row.project)!==row.client_id)return false;
 try{
  const ticket=await readTicket(settings,row,ticketId);
  if(ticket.ticket_vendor_ticket_number!==externalReference(id))return false;
  const status=statusOf(ticket.ticket_status);
  const label=[ticket.ticket_prefix,ticket.ticket_number].filter(Boolean).join('');
  return tx(()=>{
   const now=Date.now();
   if(!run(`UPDATE OR IGNORE support_itflow SET state='linked',ticket_id=?,reference=?,checked_at=?,next_check=?,check_failed=0
     WHERE request_id=? AND state='review'`,ticketId,referenceFor({ticket_reference:label},ticketId),now,now+2*minute,id).changes)return false;
   syncStatus(row,status);
   return status;
  });
 }catch{return false;}
}

export const itflowQueueOwnsStatus=state=>['queued','creating','linked'].includes(state);
export const itflowRecoveryReference=externalReference;
