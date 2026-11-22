import session from 'express-session';
import argon from 'argon2';
import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {get,run,tx} from './db.js';
export const secret=()=>randomBytes(32).toString('base64url');
export const hash=value=>createHash('sha256').update(String(value)).digest('hex');
export const same=(a,b)=>timingSafeEqual(Buffer.from(hash(a)),Buffer.from(hash(b)));
export const password=value=>argon.hash(value);
export const verify=(hash,value)=>argon.verify(hash,value);
export const validPassword=value=>typeof value==='string'&&value.length>=12&&value.length<=128;
export async function recoverAdmin(email,value){
 const serverSecret=process.env.SESSION_SECRET;
 if(!email||!serverSecret||!validPassword(value))return 'invalid';
 if(!get('SELECT 1 FROM users WHERE email=? AND project IS NULL',email))return 'missing';
 const request=createHmac('sha256',serverSecret).update('star90:admin-recovery:'+JSON.stringify([email,value])).digest('hex');
 if(get('SELECT 1 FROM admin_recoveries WHERE request=?',request))return 'used';
 const next=await password(value);
 return tx(()=>{
  if(get('SELECT 1 FROM admin_recoveries WHERE request=?',request))return 'used';
  if(!run('UPDATE users SET password=? WHERE email=? AND project IS NULL',next,email).changes)return 'missing';
  run('DELETE FROM tokens WHERE email=? AND kind=?',email,'reset');
  run("DELETE FROM sessions WHERE json_extract(data,'$.email')=?",email);
  run('INSERT INTO admin_recoveries(request,email) VALUES(?,?)',request,email);
  return 'applied';
 });
}
class Store extends session.Store {
 get(sid,cb){try{cb(null,JSON.parse(get('SELECT data FROM sessions WHERE sid=? AND expires>?',sid,Date.now())?.data||'null'));}catch(e){cb(e);}}
 set(sid,value,cb){try{run('INSERT OR REPLACE INTO sessions VALUES(?,?,?)',sid,JSON.stringify(value),Date.now()+8*3600000);}catch(e){return cb(e);}cb();}
 destroy(sid,cb){try{run('DELETE FROM sessions WHERE sid=?',sid);}catch(e){return cb(e);}cb();}
}
export function sessions(){
 if(process.env.NODE_ENV==='production'&&!process.env.SESSION_SECRET) throw Error('Configure SESSION_SECRET');
 return session({name:'star90.sid',secret:process.env.SESSION_SECRET||secret(),store:new Store(),resave:false,saveUninitialized:false,cookie:{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:8*3600000}});
}
