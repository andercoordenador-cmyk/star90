import {pilot} from './ig-pilot.js';
import {storage,agencyFetch} from './star-runtime.js';
import {randomBytes} from 'node:crypto';
const {PATH,PORT,RENDER_EXTERNAL_URL}=process.env;
const workspace='am-consultoria',company='star90';
const database=storage(process.env);
const optional=Object.fromEntries(['AGENCY_GROQ_API_KEY','MARKETING_PAUSED'].map(k=>[k,process.env[k]]).filter(([,v])=>v));
if(database.REQUIRE_TURSO)for(const key of ['META_INSTAGRAM_APP_SECRET','SDR_TOKEN_KEY']){
 if(process.env[key])optional[key]=process.env[key];
}
if(database.REQUIRE_TURSO)optional.META_INSTAGRAM_APP_ID=pilot.app;
process.env={PATH,PORT:PORT||'10000',HOST:'0.0.0.0',NODE_ENV:'production',TRUST_PROXY:'1',
 APP_URL:RENDER_EXTERNAL_URL||'https://localhost',SESSION_SECRET:randomBytes(48).toString('hex'),
 ...database,CRM_ENABLED:'1',MARKETING_PAUSED:'0',...optional,MARKETING_CAPTURE:'0',MARKETING_IG_PUBLISH:'0',
 MARKETING_INSIGHTS:'0',MARKETING_SCHEDULER:'0',PILOT_ONLY:'1',
 MARKETING_ACCESS:'[]'};
globalThis.fetch=agencyFetch(globalThis.fetch);
const {run}=await import('./db.js');
const {initializeCrm}=await import('./crm.js');
initializeCrm(null);
run("INSERT INTO crm_companies(workspace_id,id,name) VALUES(?,?,'STAR 90') ON CONFLICT(workspace_id,id) DO NOTHING",workspace,company);
await import('./server.js');
