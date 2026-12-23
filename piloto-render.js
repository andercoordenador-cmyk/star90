import {randomBytes} from 'node:crypto';
const users=JSON.parse(Buffer.from(process.env.PILOT_ACCOUNTS||'','base64').toString());
if(users.length!==2||users.some(u=>!u.password.startsWith('$argon2')))throw Error('Configuração do piloto inválida');
const {PATH,PORT,RENDER_EXTERNAL_URL}=process.env;
const workspace='am-consultoria',company='piloto';
process.env={PATH,PORT:PORT||'10000',HOST:'0.0.0.0',NODE_ENV:'production',TRUST_PROXY:'1',
 APP_URL:RENDER_EXTERNAL_URL||'https://localhost',SESSION_SECRET:randomBytes(48).toString('hex'),
 DATABASE_PATH:':memory:',CRM_ENABLED:'1',MARKETING_PAUSED:'1',MARKETING_CAPTURE:'0',MARKETING_IG_PUBLISH:'0',
 MARKETING_INSIGHTS:'0',MARKETING_SCHEDULER:'0',PILOT_ONLY:'1',
 MARKETING_ACCESS:JSON.stringify(users.map(({email})=>({workspace,company,email})))};
globalThis.fetch=async()=>{throw Error('Integrações suspensas no piloto')};
const {run}=await import('./db.js');
const {initializeCrm}=await import('./crm.js');
for(const u of users){
 run('INSERT INTO users(email,password) VALUES(?,?)',u.email,u.password);
 run('INSERT INTO crm_scoped_users VALUES(?)',u.email);
}
initializeCrm(users[0].email);
run("INSERT INTO crm_memberships(workspace_id,user_email,role) VALUES(?,?,'admin')",workspace,users[1].email);
run("INSERT INTO crm_companies(workspace_id,id,name) VALUES(?,?,'Piloto Rosangela · Teste temporário')",workspace,company);
const {save,fields,specialists}=await import('./marketing.js');
save([workspace,company,users[0].email],0,{...Object.fromEntries(Object.keys(fields).map(k=>[k,''])),
 offerings:'Exemplo · Consultoria comercial',audience:'Exemplo · Pequenas empresas',goals:'Testar o fluxo manual sem publicação externa',team:specialists});
await import('./server.js');
