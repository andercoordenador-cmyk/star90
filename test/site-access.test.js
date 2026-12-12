import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {siteAccess} from '../site-access.js';

test('a proteção cobre recursos e POSTs, aceita a senha e pode ser desligada',async()=>{
 const unauthorized='Site em construção';
 const password='somente-teste-até-reiniciar';
 const basic=value=>({Authorization:'Basic '+Buffer.from('am:'+value).toString('base64')});
 for(const [enabled,secret] of [['1',password],['1',''],['0','']]){
  process.env.SITE_ACCESS_ENABLED=enabled;
  process.env.SITE_ACCESS_PASSWORD=secret;
  const app=express();
  siteAccess(app);
  app.get('/healthz',(_req,res)=>res.send(res.locals.construction||'healthy'));
  app.use((_req,res)=>res.send('Conteúdo'));
  const server=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  try{
   const url='http://127.0.0.1:'+server.address().port;
   for(const [path,method] of [['/','GET'],['/marca-01.webp','GET'],['/entrar','GET'],['/contato','POST'],['/api/chat-comercial/mensagem','POST']]){
    const response=await fetch(url+path,{method,headers:basic('incorreta')});
    assert.equal(response.status,enabled==='0'?200:secret?401:503);
    assert.equal(await response.text(),enabled==='0'?'Conteúdo':unauthorized);
    if(enabled==='1')assert.match(response.headers.get('cache-control'),/no-store/);
   }
   const admitted=await fetch(url,{headers:basic(password)});
   assert.equal(admitted.status,enabled==='1'&&!secret?503:200);
   const health=await fetch(url+'/healthz');
   assert.equal(await health.text(),enabled==='1'?unauthorized:'healthy');
  }finally{
   await new Promise(resolve=>server.close(resolve));
  }
 }
});
