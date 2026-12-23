import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const child=spawn(process.execPath,["server.js"],{stdio:"inherit",env:{PATH:process.env.PATH,NODE_ENV:"production",HOST:"127.0.0.1",PORT:"3000",SESSION_SECRET:crypto.randomUUID(),DATABASE_PATH:":memory:",MARKETING_PAUSED:"1",CRM_ENABLED:"1"}});
try{
 for(let i=0;i<60;i++){
  if(await fetch("http://127.0.0.1:3000/healthz").then(r=>r.ok).catch(()=>false))break;
  await new Promise(r=>setTimeout(r,250));
 }
 for(const [path,status] of [["/healthz",200],["/entrar",200],["/admin/agentes/marketing/executivo",302],["/campanha/invalida",404]]){
  const r=await fetch("http://127.0.0.1:3000"+path,{redirect:"manual"});
  console.log(path,r.status);assert.equal(r.status,status);
 }
}finally{child.kill()}
