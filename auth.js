import session from 'express-session';
import argon from 'argon2';
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {get,run} from './db.js';
export const secret=()=>randomBytes(32).toString('base64url');
export const hash=value=>createHash('sha256').update(String(value)).digest('hex');
export const same=(a,b)=>timingSafeEqual(Buffer.from(hash(a)),Buffer.from(hash(b)));
export const password=value=>argon.hash(value);
export const verify=(hash,value)=>argon.verify(hash,value);
export const validPassword=value=>typeof value==='string'&&value.length>=12&&value.length<=128;
class Store extends session.Store {
 get(sid,cb){try{cb(null,JSON.parse(get('SELECT data FROM sessions WHERE sid=? AND expires>?',sid,Date.now())?.data||'null'));}catch(e){cb(e);}}
 set(sid,value,cb){try{run('INSERT OR REPLACE INTO sessions VALUES(?,?,?)',sid,JSON.stringify(value),Date.now()+8*3600000);}catch(e){return cb(e);}cb();}
 destroy(sid,cb){try{run('DELETE FROM sessions WHERE sid=?',sid);}catch(e){return cb(e);}cb();}
}
export function sessions(){
 if(process.env.NODE_ENV==='production'&&!process.env.SESSION_SECRET) throw Error('Configure SESSION_SECRET');
 return session({name:'star90.sid',secret:process.env.SESSION_SECRET||secret(),store:new Store(),resave:false,saveUninitialized:false,cookie:{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:8*3600000}});
}
