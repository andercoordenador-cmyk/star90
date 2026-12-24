import {pilot,unified,unifiedLogin,unifiedAccount} from './ig-pilot.js';
import {haltJobs} from './editorial-policy.js';
import {randomUUID} from 'node:crypto';
import {hash,secret} from './auth.js';
import {seal,unseal,metaId} from './crm-sdr-meta.js';
import {brand} from './marketing.js';
import {get,run,tx} from './db.js';

export const igPath='/admin/agentes/marketing/instagram';
const basic='instagram_business_basic';
export const publishScope='instagram_business_content_publish',insightScope='instagram_business_manage_insights';
const graph='https://graph.instagram.com';
const day=86400000;
export function config(){
 const origin=process.env.APP_URL||process.env.RENDER_EXTERNAL_URL;
 const app=process.env.META_INSTAGRAM_APP_ID;
 if(unified()&&(origin!==pilot.origin||app!==pilot.app))return null;
 const version=process.env.META_GRAPH_VERSION||'v27.0';
 if(!URL.canParse(origin)||new URL(origin).protocol!=='https:'||!metaId(app)||
 !process.env.META_INSTAGRAM_APP_SECRET?.trim()||!/^v\d+\.\d+$/.test(version)||
 !/^[a-f0-9]{64}$/i.test(process.env.SDR_TOKEN_KEY||process.env.META_TOKEN_KEY||''))return null;
 return {origin:new URL(origin).origin,app,version,redirect:new URL(igPath+'/callback',origin).href};
}
export function ensure(ok){
 if(!ok)throw Error('Operação do Instagram indisponível');
}
async function request(url,token,body){
 const headers=token?{Authorization:'Bearer '+token}:{};
 const response=await fetch(url,{method:body?'POST':'GET',body,headers,redirect:'error',signal:AbortSignal.timeout(15000)});
 const data=await response.json();
 if(unified()&&(!response.ok||data?.error)){
  const err=Error('Consulta à Meta recusada');
  err.metaCode=data?.error?.code;
  throw err;
 }
 ensure(response.ok);
 ensure(data&&!data.error);
 return data;
}
export function api(token,path,body){
 return request(graph+'/'+config().version+'/'+path,token,body?new URLSearchParams(body):undefined);
}
export function logEvent([w,c,email],action,account=null,job=null){
 run('INSERT INTO ig_events VALUES(?,?,?,?,?,?,?)',w,c,email,Date.now(),action,account,job);
}
export const accountFor=([w,c])=>get('SELECT * FROM ig_accounts WHERE workspace_id=? AND company_id=?',w,c);
const context=([w,c],id)=>JSON.stringify(unified()?[w,'marketing-ig',c,id,pilot.business,pilot.configuration]:[w,'marketing-ig',c,id]);
export function authorized(scope,permission,revision){
 const a=accountFor(scope);
 ensure(brand(scope)&&config()&&a&&a.expires>Date.now()&&(!revision||a.revision===revision)
  &&(!permission||a.scopes.split(',').includes(permission)));
 return {...a,token:unseal(a.credential,context(scope,a.account))};
}
export function authorize(scope,session,body){
 const cfg=config();
 ensure(cfg&&brand(scope)&&session&&typeof body.username==='string');
 const expected=body.username.trim().replace(/^@/,'').toLowerCase();
 ensure(/^[a-z0-9_.]{1,30}$/.test(expected));
 const state=secret();
 if(unified())ensure(expected===pilot.username&&!body.publish&&!body.insights);
 const scopes=[unified()?'instagram_basic':basic];
 if(process.env.PILOT_ONLY!=='1'&&body.publish==='yes')scopes.push(publishScope);
 if(body.insights==='yes')scopes.push(insightScope);
 tx(()=>{
  run('DELETE FROM ig_auth_requests WHERE abs(expires)<=? OR (workspace_id=? AND company_id=?)',Date.now(),scope[0],scope[1]);
  run('INSERT INTO ig_auth_requests VALUES(?,?,?,?,?,?,?,?)',hash(state),hash(session),scope[2],scope[0],scope[1],expected,scopes.join(','),Date.now()+600000);
 });
 if(unified())return unifiedLogin(cfg.redirect,state);
 return 'https://www.instagram.com/oauth/authorize?'+new URLSearchParams({client_id:cfg.app,redirect_uri:cfg.redirect,
  response_type:'code',state,enable_fb_login:'0',force_authentication:'1',scope:scopes.join(',')});
}
export function consume(session,email,state){
 if(typeof state!=='string'||state.length!==43||!session)return;
 return tx(()=>{
  const r=get('SELECT * FROM ig_auth_requests WHERE state_hash=? AND session_hash=? AND actor=? AND expires>?',hash(state),hash(session),email,Date.now());
  if(!r||!run('UPDATE ig_auth_requests SET expires=-expires WHERE state_hash=? AND expires>0',r.state_hash).changes)return;
  return r;
 });
}
function expiry(token){
 const seconds=Number(token.expires_in);
 ensure(typeof token.access_token==='string'&&token.access_token.length&&Number.isSafeInteger(seconds)&&seconds>0&&seconds<=61*86400);
 return Date.now()+1000*seconds;
}
export async function connect(r,code){
 const scope=[r.workspace_id,r.company_id,r.actor],cfg=config();
 ensure(cfg&&brand(scope)&&typeof code==='string'&&code.length>0&&code.length<=(unified()?8192:2048));
 const {token,me}=unified()?await unifiedAccount(request,ensure,code,cfg,r):await directAccount(cfg,r,code);
 const expires=expiry(token);
 const account=String(me.user_id??''),kind=String(me.account_type).toUpperCase();
 ensure(metaId(account)&&me.username?.toLowerCase()===r.expected&&(unified()?kind==='PROFESSIONAL':['BUSINESS','MEDIA_CREATOR','CREATOR'].includes(kind)));
 const credential=seal(token.access_token,context(scope,account));
 tx(()=>{
  ensure(brand(scope)&&run('DELETE FROM ig_auth_requests WHERE state_hash=? AND expires<0 AND -expires>?',r.state_hash,Date.now()).changes);
  const existing=accountFor(scope);
  ensure(!existing||existing.account===account);
  run(`INSERT INTO ig_accounts VALUES(?,?,?,?,?,?,?,?,?,?)
   ON CONFLICT(workspace_id,company_id) DO UPDATE SET username=excluded.username,kind=excluded.kind,
   scopes=excluded.scopes,credential=excluded.credential,issued=excluded.issued,expires=excluded.expires,revision=excluded.revision`,
   scope[0],scope[1],account,me.username,kind,r.scopes,credential,Date.now(),expires,randomUUID());
  logEvent(scope,'connect',account);
 });
}
export async function refresh(scope){
 ensure(!unified());
 const a=authorized(scope);
 ensure(Date.now()-a.issued>=day);
 const data=await request(graph+'/refresh_access_token?'+new URLSearchParams({grant_type:'ig_refresh_token',access_token:a.token}));
 const expires=expiry(data);
 tx(()=>{
  ensure(brand(scope)&&run(`UPDATE ig_accounts SET credential=?,issued=?,expires=?,revision=?
   WHERE workspace_id=? AND company_id=? AND revision=?`,seal(data.access_token,context(scope,a.account)),Date.now(),
   expires,randomUUID(),scope[0],scope[1],a.revision).changes);
  logEvent(scope,'refresh',a.account);
 });
}
export function disconnect(scope){
 tx(()=>{
  ensure(brand(scope));
  const [w,c]=scope,a=accountFor(scope);
  run('DELETE FROM ig_auth_requests WHERE workspace_id=? AND company_id=?',w,c);
  run('UPDATE performance_settings SET enabled=0 WHERE workspace_id=? AND company_id=?',w,c);
  haltJobs(scope,'cancelled','Conta desconectada');
  run("UPDATE editorial_policy SET renew=0,draft_version=NULL,mode='manual' WHERE workspace_id=? AND company_id=?",w,c);
  run('DELETE FROM ig_accounts WHERE workspace_id=? AND company_id=?',w,c);
  run("UPDATE ig_posts SET status='cancelled' WHERE workspace_id=? AND company_id=? AND status IN ('building','children','waiting','ready')",w,c);
  logEvent(scope,'disconnect',a?.account);
 });
}

async function directAccount(cfg,r,code){
 const form=new FormData();
 for(const [k,v] of Object.entries({client_id:cfg.app,client_secret:process.env.META_INSTAGRAM_APP_SECRET,
  grant_type:'authorization_code',redirect_uri:cfg.redirect,code}))form.append(k,v);
 const result=await request('https://api.instagram.com/oauth/access_token',null,form);
 const short=result.data?.[0]??result;
 ensure(typeof short.access_token==='string'&&short.access_token);
 const permissions=String(short.permissions??'').split(/[, ]+/);
 ensure(r.scopes.split(',').every(s=>permissions.includes(s)));
 const token=await request(graph+'/access_token?'+new URLSearchParams({grant_type:'ig_exchange_token',
  client_secret:process.env.META_INSTAGRAM_APP_SECRET,access_token:short.access_token}));
 expiry(token);
 const me=await api(token.access_token,'me?fields=user_id,username,account_type');
 return {token,me};
}
