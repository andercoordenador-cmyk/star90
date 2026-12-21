import {sendOpenwa} from './crm-sdr-openwa.js';
import {hkdfSync,createCipheriv,createDecipheriv,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';

const version=()=>process.env.META_GRAPH_VERSION||'v27.0';
const graph='https://graph.facebook.com';
const ig='https://graph.instagram.com';
export const metaId=value=>typeof value==='string'&&/^\d{1,40}$/.test(value);
export const publicBase=()=>process.env.APP_URL||process.env.RENDER_EXTERNAL_URL||'http://localhost:3000';
export const waConfig=()=>({app:process.env.META_APP_ID,config:process.env.META_WHATSAPP_CONFIG_ID,version:version()});
export const igConfig=()=>({app:process.env.META_INSTAGRAM_APP_ID,redirect:new URL('/admin/crm/sdr/instagram/callback',publicBase()).href});
function key(){
 const hex=process.env.SDR_TOKEN_KEY||process.env.META_TOKEN_KEY||'';
 if(!/^[a-f0-9]{64}$/i.test(hex))throw Error('SDR_TOKEN_KEY ausente');
 return Buffer.from(hex,'hex');
}
export const localReady=()=>Buffer.byteLength(process.env.SESSION_SECRET||'')>=32;
function localKey(scope){
 const [,platform]=JSON.parse(scope);
 if(!localReady()||!['openwa','openwa-webhook'].includes(platform))throw Error('Chave local indisponível');
 return Buffer.from(hkdfSync('sha256',process.env.SESSION_SECRET,'star90/openwa/v1',scope,32));
}
export function seal(token,scope,local=false){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',local?localKey(scope):key(),iv);
 cipher.setAAD(Buffer.from(scope));
 const encrypted=Buffer.concat([cipher.update(token,'utf8'),cipher.final()]);
 return (local?'local1.':'')+[iv,cipher.getAuthTag(),encrypted].map(v=>v.toString('base64url')).join('.');
}
export function unseal(value,scope){
 const local=value.startsWith('local1.');
 const [iv,tag,data]=(local?value.slice(7):value).split('.').map(v=>Buffer.from(v,'base64url'));
 const decipher=createDecipheriv('aes-256-gcm',local?localKey(scope):key(),iv);
 decipher.setAAD(Buffer.from(scope));decipher.setAuthTag(tag);
 return Buffer.concat([decipher.update(data),decipher.final()]).toString('utf8');
}
export const scopedKey=(workspace,platform,id)=>JSON.stringify([workspace,platform,id]);
export const sealChannel=(token,workspace,platform,id)=>seal(token,scopedKey(workspace,platform,id));
export const tokenFor=channel=>unseal(channel.secret,scopedKey(channel.workspace_id,channel.platform,channel.external_id));
export function verifyMeta(platform,raw,signature){
 const secret=platform==='instagram'?process.env.META_INSTAGRAM_WEBHOOK_SECRET||process.env.META_INSTAGRAM_APP_SECRET:process.env.META_APP_SECRET;
 if(!secret||!Buffer.isBuffer(raw)||!/^sha256=[a-f0-9]{64}$/i.test(signature||''))return false;
 return timingSafeEqual(Buffer.from(signature.slice(7),'hex'),createHmac('sha256',secret).update(raw).digest());
}
const objectArray=value=>Array.isArray(value)?value.filter(item=>item&&typeof item==='object'):[];
const bodyText=value=>typeof value==='string'?value.trim().slice(0,4000):'';
const eventTime=(raw,scale)=>{
 const stamp=Number(raw)*scale;
 return Number.isFinite(stamp)&&stamp>0?Math.min(Math.trunc(stamp),Date.now()):Date.now();
};
export function metaMessages(platform,payload){
 const entries=objectArray(payload?.entry),events=[];
 if(platform==='whatsapp'&&payload?.object==='whatsapp_business_account'){
  for(const entry of entries)for(const change of objectArray(entry.changes)){
   const {value}=change;
   if(change.field!=='messages'||!metaId(value?.metadata?.phone_number_id))continue;
   for(const message of objectArray(value.messages)){
    if(!metaId(message.from)||typeof message.id!=='string'||!message.id||message.id.length>250)continue;
    const name=objectArray(value.contacts).find(c=>c.wa_id===message.from)?.profile?.name;
    const text=bodyText(message.text?.body||message.button?.text||message.interactive?.button_reply?.title||message.interactive?.list_reply?.title);
    events.push({account:value.metadata.phone_number_id,contact:message.from,name:bodyText(name).slice(0,150),
     id:message.id,text:text||'[Mensagem não textual]',textual:Boolean(text),at:eventTime(message.timestamp,1000)});
   }
  }
 }
 if(platform==='instagram'&&payload?.object==='instagram'){
  for(const entry of entries){
   if(!metaId(entry.id))continue;
   for(const item of objectArray(entry.messaging)){
    const {message}=item;
    const id=message?.mid;
    if(item.recipient?.id!==entry.id||item.sender?.id===entry.id||!metaId(item.sender?.id)||message?.is_echo||message?.is_deleted||
       typeof id!=='string'||!id||id.length>250)continue;
    const text=bodyText(message.text);
    events.push({account:entry.id,contact:item.sender.id,name:'Contato do Instagram',id,text:text||'[Mensagem não textual]',
     textual:Boolean(text),at:eventTime(item.timestamp,1)});
   }
  }
 }
 return events;
}
async function metaRequest(url,{token,body,form}={}){
 const response=await fetch(url,{method:body||form?'POST':'GET',
  headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},
  body:body?JSON.stringify(body):form,signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Object.assign(Error('A Meta recusou a operação.'),{definite:response.status<500&&response.status!==408});
 const result=await response.json();
 if(result.error)throw Object.assign(Error('Operação rejeitada pela Meta.'),{definite:true});
 return result;
}
export async function sendChannelMessage(channel,recipient,text,template=null,video=null){
 if(channel.mode==='demo')return 'demo-'+randomBytes(12).toString('hex');
 const token=tokenFor(channel);
 if(channel.platform==='openwa')return sendOpenwa(channel,recipient,text,token);
 if(channel.platform==='whatsapp'){
  const content=video?{type:'video',video:{id:video}}:template?{type:'template',template:{name:template.name,language:{code:template.language}}}:
   {type:'text',text:{body:text,preview_url:false}};
  const data=await metaRequest(`${graph}/${version()}/${channel.external_id}/messages`,{token,
   body:{messaging_product:'whatsapp',recipient_type:'individual',to:recipient,...content}});
  if(!data.messages?.[0]?.id)throw Error('Envio sem identificador');
  return data.messages[0].id;
 }
 const data=await metaRequest(`${ig}/${version()}/${channel.external_id}/messages`,{token,
  body:{recipient:{id:recipient},message:{text}}});
 if(!data.message_id)throw Error('Envio sem identificador');
 return data.message_id;
}
export async function approvedTemplate(channel,name,language){
 if(channel.mode==='demo')return name==='retorno_piloto'&&language==='pt_BR';
 if(!metaId(channel.business_id))return false;
 const url=new URL(`${graph}/${version()}/${channel.business_id}/message_templates`);
 url.search=new URLSearchParams({name,fields:'name,language,status,components',limit:'100'});
 const data=await metaRequest(url,{token:tokenFor(channel)});
 return data.data?.some(entry=>entry.name===name&&entry.language===language&&entry.status==='APPROVED'&&
  entry.components?.every(part=>['BODY','FOOTER'].includes(part.type)&&!(/\{\{/.test(part.text||''))))||false;
}
export async function exchangeWhatsApp(code,business,phone,pin,reserve){
 const {app}=waConfig();
 if(!app||!process.env.META_APP_SECRET||!metaId(business)||!metaId(phone)||typeof code!=='string'||code.length>2000)throw Error('Dados do WhatsApp incompletos.');
 const url=new URL(`${graph}/${version()}/oauth/access_token`);
 url.search=new URLSearchParams({client_id:app,client_secret:process.env.META_APP_SECRET,code});
 const {access_token:token}=await metaRequest(url);
 if(!token)throw Error('Token da Meta ausente.');
 const data=await metaRequest(`${graph}/${version()}/${business}/phone_numbers?fields=id,display_phone_number&limit=100`,{token});
 const asset=data.data?.find(number=>number.id===phone);
 if(!asset)throw Error('Número fora da conta autorizada.');
 const record={platform:'whatsapp',external:phone,business,label:asset.display_phone_number||'WhatsApp Business',token};
 await reserve(record);
 if(pin){
  if(!/^\d{6}$/.test(pin))throw Error('PIN deve ter seis dígitos.');
  await metaRequest(`${graph}/${version()}/${phone}/register`,{token,body:{messaging_product:'whatsapp',pin}});
 }
 await metaRequest(`${graph}/${version()}/${business}/subscribed_apps`,{token,body:{}});
 return record;
}
export async function exchangeInstagram(code,reserve){
 const {app,redirect}=igConfig(),secret=process.env.META_INSTAGRAM_APP_SECRET;
 if(!app||!secret||typeof code!=='string'||code.length>2000)throw Error('Dados do Instagram incompletos.');
 const short=await metaRequest('https://api.instagram.com/oauth/access_token',{form:new URLSearchParams({
  client_id:app,client_secret:secret,grant_type:'authorization_code',redirect_uri:redirect,code
 })});
 const url=new URL(ig+'/access_token');
 url.search=new URLSearchParams({grant_type:'ig_exchange_token',client_secret:secret,access_token:short.access_token});
 const {access_token:token}=await metaRequest(url);
 if(!token)throw Error('Token do Instagram ausente.');
 const account=await metaRequest(`${ig}/${version()}/me?fields=user_id,username`,{token});
 const id=String(account.user_id||account.id||'');
 if(!metaId(id))throw Error('Conta profissional não identificada.');
 const record={platform:'instagram',external:id,business:null,label:account.username||'Instagram Direct',token};
 await reserve(record);
 const subscription=await metaRequest(`${ig}/${version()}/${id}/subscribed_apps`,{token,body:{subscribed_fields:'messages'}});
 if(subscription.success!==true)throw Error('Inscrição do webhook do Instagram sem confirmação.');
 return record;
}
