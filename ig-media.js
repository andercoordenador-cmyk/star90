import {secret,hash} from './auth.js';
import {get,run,tx} from './db.js';
import {config,ensure} from './ig-account.js';

const block=256*1024;
function remove(where,...args){
 run('DELETE FROM ig_asset_chunks WHERE digest IN (SELECT digest FROM ig_asset_keys WHERE '+where+')',...args);
 run('DELETE FROM ig_asset_keys WHERE '+where,...args);
}
export const release=id=>tx(()=>remove('post=?',id));
export function purgeMedia(){
 if(get('SELECT 1 FROM ig_asset_keys WHERE expires<=? LIMIT 1',Date.now()))
  tx(()=>remove('expires<=?',Date.now()));
}
export function expose([w,c,email],id,data,type){
 const key=secret(),digest=hash(key);
 tx(()=>{
  remove('expires<=?',Date.now());
  ensure(get('SELECT coalesce(sum(size),0) AS n FROM ig_asset_keys').n+data.length<=48*1024*1024);
  run('INSERT INTO ig_asset_keys VALUES(?,?,?,?,?,?,?,?)',digest,w,c,id,email,Date.now()+1200000,type,data.length);
  for(let i=0;i<data.length;i+=block)
   run('INSERT INTO ig_asset_chunks VALUES(?,?,?)',digest,i/block,data.subarray(i,i+block));
 });
 return config().origin+'/midia-ig/'+key;
}
export function mediaKey(key){
 if(!/^[\w-]{43}$/.test(key))return;
 const r=get('SELECT * FROM ig_asset_keys WHERE digest=? AND expires>?',hash(key),Date.now());
 if(r)return {...r,id:r.post,scope:[r.workspace_id,r.company_id,r.actor]};
}
export function mediaBytes(item,start,end){
 const chunks=[];
 for(let i=Math.floor(start/block);i<=Math.floor(end/block);i++){
  const row=get('SELECT data FROM ig_asset_chunks WHERE digest=? AND seq=?',item.digest,i);
  ensure(row);
  chunks.push(Buffer.from(row.data));
 }
 return Buffer.concat(chunks).subarray(start%block,start%block+end-start+1);
}
