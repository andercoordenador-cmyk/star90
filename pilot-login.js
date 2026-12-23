import {save,latest,fields,specialists} from './marketing.js';
import {verify,randomUUID} from 'node:crypto';
import publicKey from './pilot-key.js';
import {run,get,tx} from './db.js';
export function acceptPilot(email,ticket){
 if(typeof ticket!=='string'||ticket.length>200)return false;
 const [role,expires,nonce,sig,...tail]=ticket.split('.');
 if(tail.length||!['admin','owner'].includes(role)||!/^\d{13}$/.test(expires)||Number(expires)<=Date.now()||!nonce||!sig)return false;
 if(!verify(null,Buffer.from([role,expires,nonce].join('.')+'|'+email),publicKey,Buffer.from(sig,'base64url')))return false;
 const workspace='am-consultoria',company='piloto';
 tx(()=>{
  if(get('SELECT 1 FROM users WHERE email=?',email))return;
  run('INSERT INTO users(email,password) VALUES(?,?)',email,randomUUID());
  run('INSERT INTO crm_scoped_users VALUES(?)',email);
  run('INSERT INTO crm_memberships(workspace_id,user_email,role) VALUES(?,?,?)',workspace,email,role);
 });
 const grants=JSON.parse(process.env.MARKETING_ACCESS);
 if(!grants.some(g=>g.email===email))process.env.MARKETING_ACCESS=JSON.stringify([...grants,{workspace,company,email}]);
 const scope=[workspace,company,email];
 if(!latest(scope))save(scope,0,{...Object.fromEntries(Object.keys(fields).map(k=>[k,''])),offerings:'Exemplo · Consultoria comercial',audience:'Exemplo · Pequenas empresas',goals:'Testar fluxo manual',team:specialists});
 return true;
}
