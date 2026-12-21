import {test} from 'node:test'
import assert from 'node:assert/strict'
import {prepare,allowed} from './painel.mjs'
const id='73933840-dcaf-4012-8030-bc37d1594c5d'
const token='owa_k1_'+'a'.repeat(64)
test('cria sessão, assina webhook e limita a chave sem duplicar',async()=>{
 const calls=[],state={secret:'a'.repeat(64)}
 const api=async(path,body)=>{
  if(body)calls.push([path,body])
  if(!body&&path==='sessions/'+id)return {status:state.started?'ready':'created'}
  if(!body)return []
  if(path==='sessions')return {id}
  if(path==='auth/api-keys')return {apiKey:token}
  if(path.endsWith('/start'))state.started=true
 }
 await prepare(api,state,()=>{})
 await prepare(api,state,()=>{})
 assert.equal(calls.length,4)
 assert.deepEqual(calls[1][1],{secret:state.secret,url:'https://grupoamconsultoria.com.br/webhooks/sdr/openwa',events:['message.received']})
 assert.deepEqual(calls[2][1].allowedSessions,[id])
 assert.equal(calls[2][1].role,'operator')
 assert.equal(state.token,token)
})
test('recusa gateway compartilhado',async()=>{
 await assert.rejects(prepare(async()=>[{id}],{},()=>{}),/dedicado/)
})
test('proxy bloqueia painel, QR, administração, outras sessões e chaves inválidas',()=>{
 const path='/api/sessions/'+id
 const check=(url,method='GET',key=token)=>allowed({url,method,headers:{'x-api-key':key}},{id,token})
 assert.ok(check(path))
 assert.ok(check(path+'/messages/send-text','POST'))
 for(const url of ['/',path+'/qr',path+'/../admin','/api/auth/api-keys',path+'2',path+'?admin=true'])assert.equal(check(url),false)
 assert.equal(check(path,'GET',''),false)
 assert.equal(check(path,'DELETE'),false)
})
