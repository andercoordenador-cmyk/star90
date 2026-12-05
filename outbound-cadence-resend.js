import {z} from 'zod';

const root='https://api.resend.com';
const clean=value=>typeof value==='string'?value.trim().toLowerCase():'';
export const addresses=value=>(Array.isArray(value)?value:[value]).filter(item=>typeof item==='string').map(item=>clean(item.match(/<([^<>]+)>/)?.[1]||item));
export const validRecipient=value=>typeof value==='string'&&value.length<=254&&z.email().safeParse(value).success;
export function cadenceChannel(){
 const apiKey=process.env.OUTBOUND_RESEND_API_KEY?.trim();
 const sender=clean(process.env.OUTBOUND_RESEND_FROM);
 const replyDomain=clean(process.env.OUTBOUND_REPLY_DOMAIN);
 if(!apiKey||!validRecipient(sender)||!validRecipient('verificacao@'+replyDomain)||!replyDomain.includes('.'))return null;
 return {apiKey,sender,replyDomain,key:sender+'>'+replyDomain};
}

async function request(config,path,options={}){
 const response=await fetch(root+path,{
  method:options.body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(6500),
  headers:{Authorization:'Bearer '+config.apiKey,Accept:'application/json','User-Agent':'STAR90-Outbound/1.0',
   ...(options.body?{'Content-Type':'application/json','Idempotency-Key':options.idempotency}: {})},
  body:options.body?JSON.stringify(options.body):undefined
 });
 if(!response.ok){
  const details={
   400:'O provedor rejeitou os dados da mensagem.',
   401:'A chave do Resend foi recusada.',
   403:'Confira a chave e a autorização do remetente no Resend.',
   422:'O Resend rejeitou o endereço ou os dados da mensagem.',
   429:'O limite do Resend foi atingido. Tente novamente mais tarde.'
  };
  throw Object.assign(Error(details[response.status]||'O Resend não confirmou a operação.'),{definite:Boolean(details[response.status])});
 }
 return response.json();
}

export async function sendEmail(config,{id,to,subject,text,reply,unsubscribe}){
 const headers=unsubscribe?{'List-Unsubscribe':'<'+unsubscribe+'>'}:undefined;
 const result=await request(config,'/emails',{idempotency:id,body:{from:config.sender,to:[to],subject,text,reply_to:reply?[reply]:undefined,headers}});
 if(typeof result.id!=='string'||!/^[a-zA-Z0-9-]{1,100}$/.test(result.id))throw Error('O Resend não forneceu o identificador do envio.');
 return result.id;
}

export const getSent=(config,id)=>request(config,'/emails/'+encodeURIComponent(id));
export const getReceived=(config,id)=>request(config,'/emails/receiving/'+encodeURIComponent(id));
export async function listEmails(config,path,params){
 const query=new URLSearchParams({limit:'100',...params});
 const result=await request(config,path+'?'+query);
 if(!Array.isArray(result.data)||typeof result.has_more!=='boolean')throw Error('Resposta de consulta inválida.');
 return result;
}
export async function locateSent(config,replyAddress,recipient,knownAfter){
 let after;
 for(let page=0;page<4;page++){
  const result=await listEmails(config,'/emails',after?{after}:{});
  const match=result.data.find(item=>addresses(item.reply_to).includes(replyAddress)&&addresses(item.to).includes(recipient)&&addresses(item.from).includes(config.sender));
  if(match&&typeof match.id==='string')return match;
  const last=result.data.at(-1);
  if(!result.has_more||!last||Date.parse(last.created_at)<knownAfter-300000)break;
  after=last.id;
 }
 return null;
}
