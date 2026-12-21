import {randomBytes} from 'node:crypto'
import {readFileSync,writeFileSync,renameSync} from 'node:fs'
const random=()=>randomBytes(32).toString('hex')
export async function rotate(s,api,save){
 const root='sessions/'+s.id
 if(!/^[a-f0-9-]{36}$/i.test(s.id)||!s.token)throw Error('Sessao ausente')
 const hooks=(await api(root+'/webhooks')).filter(h=>h.url==='https://grupoamconsultoria.com.br/webhooks/sdr/openwa')
 if(hooks.length!==1||!hooks[0].id)throw Error('Webhook da Momento nao identificado')
 const keys=(await api('auth/api-keys')).filter(k=>k.role==='operator'&&k.allowedSessions?.length===1&&k.allowedSessions[0]===s.id&&k.keyPrefix===s.token.slice(0,12))
 if(keys.length!==1||!keys[0].id)throw Error('Chave da sessao nao identificada')
 const old=keys[0]
 if(!s.pending){
  const fresh=await api('auth/api-keys','POST',{name:'momento-'+random().slice(0,10),role:'operator',allowedSessions:[s.id]})
  if(!/^[\w.-]{16,512}$/.test(fresh.apiKey)||fresh.apiKey===s.token)throw Error('Chave nova invalida')
  s.pending={token:fresh.apiKey,secret:random(),serverKey:random()}
  save()
 }
 if((await api(root,'GET',undefined,s.pending.token)).id!==s.id)throw Error('Falha ao validar a nova chave')
 if(old.isActive!==false){
  const result=await api('auth/api-keys/'+old.id+'/revoke','POST',{})
  if(result.isActive!==false)throw Error('Revogacao nao confirmada')
 }
 await api(root+'/webhooks/'+hooks[0].id,'PUT',{secret:s.pending.secret})
 Object.assign(s,s.pending)
 delete s.pending
 save()
}
if(process.argv[1]==='-'){
 const path='/config/momento.json'
 try{
  const s=JSON.parse(readFileSync(path,'utf8'))
  const master=readFileSync('/dados/.api-key','utf8').trim()
  async function api(route,method='GET',body,key=master){
   const r=await fetch('http://gateway:2785/api/'+route,{method,redirect:'error',headers:{'X-API-Key':key,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)})
   if(!r.ok)throw Error('HTTP '+r.status)
   const data=await r.json()
   return data.data??data
  }
  await rotate(s,api,()=>{
   writeFileSync(path+'.new',JSON.stringify(s),{mode:0o600})
   renameSync(path+'.new',path)
  })
  console.log('Chaves locais renovadas. Sessao preservada.')
 }catch(e){console.error('Falha na renovacao.',/^HTTP \d+$/.test(e.message)?e.message:'Confira a sessao local.');process.exitCode=1}
}
