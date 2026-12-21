import {createServer} from 'node:http'
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {pathToFileURL} from 'node:url'

const random=()=>randomBytes(32).toString('hex')
const gateway='http://gateway:2785/api/'
const webhook='https://grupoamconsultoria.com.br/webhooks/sdr/openwa'
export async function prepare(api,s,save){
 if(!s.id){
  if((await api('sessions')).length!==0)throw Error('Use um volume vazio e dedicado.')
  const session=await api('sessions',{name:'star90-momento'})
  if(!/^[a-f0-9-]{36}$/i.test(session.id))throw Error('ID inválido')
  s.id=session.id
  save()
 }
 const path='sessions/'+s.id
 if(!s.hook){
  if((await api(path+'/webhooks')).length!==0)throw Error('Verifique o webhook existente.')
  await api(path+'/webhooks',{events:['message.received'],url:webhook,secret:s.secret})
  s.hook=true
  save()
 }
 if(!s.token){
  const key=await api('auth/api-keys',{name:'star90-momento',role:'operator',allowedSessions:[s.id]})
  if(!/^[\w.-]{16,512}$/.test(key.apiKey))throw Error('Chave inválida')
  s.token=key.apiKey
  save()
 }
 const session=await api(path)
 if(['created','disconnected'].includes(session.status))await api(path+'/start',{})
}
export function allowed(req,s){
 if(!s.token||req.headers['x-api-key']!==s.token)return false
 const path='/api/sessions/'+s.id
 return req.method==='GET'&&req.url===path||req.method==='POST'&&req.url===path+'/messages/send-text'
}
async function main(){
 const file='/config/momento.json'
 const s=existsSync(file)?JSON.parse(readFileSync(file)):{secret:random(),serverKey:random()}
 function save(){
  writeFileSync(file+'.tmp',JSON.stringify(s),{mode:0o600})
  renameSync(file+'.tmp',file)
 }
 const master=readFileSync('/dados/.api-key','utf8').trim()
 async function api(path,body){
  const res=await fetch(gateway+path,{redirect:'error',headers:{'X-API-Key':master,'Content-Type':'application/json'},method:body?'POST':'GET',body:JSON.stringify(body),signal:AbortSignal.timeout(60000)})
  if(!res.ok)throw Error(path+' HTTP '+res.status)
  const value=await res.json()
  return value.data??value
 }
 await prepare(api,s,save)
 createServer(async(req,res)=>{
  if(!allowed(req,s))return res.writeHead(404).end()
  try{
   let body=''
   if(req.method==='POST'){
    req.setEncoding('utf8')
    for await(const chunk of req){
     body+=chunk
     if(body.length>32768)return res.writeHead(413).end()
    }
    const {chatId,text}=JSON.parse(body)
    if(!/^\d{5,24}@(c\.us|s\.whatsapp\.net|lid)$/.test(chatId)||typeof text!=='string'||!text||text.length>4096)return res.writeHead(400).end()
    body=JSON.stringify({chatId,text})
   }
   const r=await fetch(gateway+req.url.slice(5),{method:req.method,redirect:'error',headers:{'X-API-Key':s.token,'Content-Type':'application/json'},body:body||undefined,signal:AbortSignal.timeout(19000)})
   if(!r.ok)return res.writeHead(r.status).end()
   const {id,status,messageId}=await r.json()
   res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({id,status,messageId}))
  }catch{res.writeHead(502).end()}
 }).listen(9090)
 createServer(async(req,res)=>{
  if(req.headers.host!=='127.0.0.1:8731'||req.method!=='GET'||req.url!=='/'||req.headers['sec-fetch-site']==='cross-site')return res.writeHead(403).end()
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'none'"})
  let info='Aguardando o WhatsApp…'
  let refresh=true
  try{
   const path='sessions/'+s.id
   const {status}=await api(path)
   if(status==='ready'){info='WhatsApp conectado. Cadastre o canal no STAR 90.';refresh=false}
   else if(status==='qr_ready'){
    const {qrCode}=await api(path+'/qr')
    if(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(qrCode))info='<p>No WhatsApp, abra Aparelhos conectados e escolha Conectar aparelho.</p><img width="320" alt="QR Code privado" src="'+qrCode+'">'
   }else if(['failed','action_required','disconnected'].includes(status)){info='Sessão interrompida. Confira o gateway e reinicie o painel.';refresh=false}
  }catch{}
  res.end('<!doctype html><html lang="pt-BR"><title>Momento · WhatsApp</title><style>body{font:18px system-ui;max-width:720px;margin:6vh auto;padding:24px;background:#102238;color:white}h1,summary{color:#ffc884}input{width:95%;padding:10px}details{margin:24px auto}</style><h1>STAR 90 · Empresa Momento</h1>'+info+(refresh?'<meta http-equiv="refresh" content="7">':'<details><summary>Dados privados de configuração</summary><p>Use a chave abaixo somente se o servidor ainda não tiver SDR_TOKEN_KEY nem META_TOKEN_KEY. Preserve qualquer chave existente.</p>'+Object.entries({'SDR_TOKEN_KEY':s.serverKey,'ID da sessão':s.id,'Chave de API':s.token,'Segredo do webhook':s.secret}).map(([k,v])=>'<p>'+k+'</p><input readonly value="'+v+'">').join('')+'</details>')+'</html>')
 }).listen(8731)
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e.message);process.exitCode=1})
