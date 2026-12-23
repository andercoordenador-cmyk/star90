import {randomBytes} from 'node:crypto';
const {PATH,PORT,RENDER_EXTERNAL_URL}=process.env;
const workspace='am-consultoria',company='piloto';
process.env={PATH,PORT:PORT||'10000',HOST:'0.0.0.0',NODE_ENV:'production',TRUST_PROXY:'1',
 APP_URL:RENDER_EXTERNAL_URL||'https://localhost',SESSION_SECRET:randomBytes(48).toString('hex'),
 DATABASE_PATH:':memory:',CRM_ENABLED:'1',MARKETING_PAUSED:'1',MARKETING_CAPTURE:'0',MARKETING_IG_PUBLISH:'0',
 MARKETING_INSIGHTS:'0',MARKETING_SCHEDULER:'0',PILOT_ONLY:'1',
 MARKETING_ACCESS:'[]'};
globalThis.fetch=async()=>{throw Error('Integrações suspensas no piloto')};
const {run}=await import('./db.js');
const {initializeCrm}=await import('./crm.js');
initializeCrm(null);
run("INSERT INTO crm_companies(workspace_id,id,name) VALUES(?,?,'Piloto Rosangela · Teste temporário')",workspace,company);
await import('./server.js');
