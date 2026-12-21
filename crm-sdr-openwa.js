import {createHmac,timingSafeEqual} from 'node:crypto';

export const openwaId=value=>typeof value==='string'&&/^[A-Za-z0-9-]{1,128}$/.test(value);
const directChat=value=>typeof value==='string'&&/^\d{5,24}@(c\.us|s\.whatsapp\.net|lid)$/.test(value);
export function verifyOpenwa(raw,signature,secret){
 if(!secret||!Buffer.isBuffer(raw)||!/^sha256=[a-f0-9]{64}$/i.test(signature||''))return false;
 return timingSafeEqual(Buffer.from(signature.slice(7),'hex'),createHmac('sha256',secret).update(raw).digest());
}
export function openwaMessages(payload){
 const data=payload?.data;
 if(payload?.event!=='message.received'||!openwaId(payload.sessionId)||data?.fromMe!==false||
    data.isGroup!==false||data.kind!=='individual'||!directChat(data.chatId)||!directChat(data.from)||
    typeof data.id!=='string'||!data.id||data.id.length>250)return [];
 const text=data.type==='text'&&typeof data.body==='string'?data.body.trim().slice(0,4000):'';
 const timestamp=Number(data.timestamp)*1000;
 if(!Number.isFinite(timestamp)||timestamp<=0)return [];
 return [{account:payload.sessionId,contact:data.chatId.replace(/@s\.whatsapp\.net$/,'@c.us'),id:data.id,
  name:'',text:text||'[Mensagem não textual]',textual:Boolean(text),at:Math.min(Math.trunc(timestamp),Date.now())}];
}
export function openwaGateway(){
 const value=process.env.OPENWA_GATEWAY_URL;
 if(!value)return null;
 try{
  const url=new URL(value);
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.search||url.hash||
     process.env.NODE_ENV==='production'&&url.protocol!=='https:')return null;
  return url.href.replace(/\/$/,'');
 }catch{return null;}
}
export function localGateway(value){
 return typeof value==='string'&&/^https:\/\/[a-z0-9-]{1,63}\.trycloudflare\.com$/.test(value)&&!/[\r\n]/.test(value);
}
function credentials(id,token){
 let gateway=openwaGateway();
 if(token.startsWith('local1:')){
  const data=JSON.parse(token.slice(7));
  if(!localGateway(data.gateway))throw Error('Túnel inválido');
  gateway=data.gateway;
  token=data.token;
 }
 if(!gateway||!openwaId(id))throw Object.assign(Error('Canal OpenWA indisponível.'),{definite:true});
 return {url:gateway+'/api/sessions/'+encodeURIComponent(id),key:token};
}
export async function verifyOpenwaSession(id,token){
 const {url,key}=credentials(id,token);
 const response=await fetch(url,{redirect:'error',headers:{'X-API-Key':key},signal:AbortSignal.timeout(8000)});
 if(!response.ok)return false;
 const data=await response.json();
 if(data.id!==id)return false;
 return ['ready','connected'].includes(data.status)?'connected':'disconnected';
}
export async function sendOpenwa(channel,recipient,text,token){
 if(!directChat(recipient))throw Object.assign(Error('Contato OpenWA inválido.'),{definite:true});
 const {url,key}=credentials(channel.external_id,token);
 const res=await fetch(url+'/messages/send-text',{
  method:'POST',redirect:'error',headers:{'X-API-Key':key,'Content-Type':'application/json'},
  body:JSON.stringify({chatId:recipient,text}),signal:AbortSignal.timeout(20000)
 });
 if(!res.ok)throw Object.assign(Error('Envio OpenWA não confirmado.'),{definite:res.status<500&&res.status!==408});
 const data=await res.json();
 if(typeof data.messageId!=='string'||!data.messageId||data.messageId.length>250)throw Error('Envio sem identificador.');
 return data.messageId;
}
