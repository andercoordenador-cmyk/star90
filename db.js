import { DatabaseSync } from 'node:sqlite';
import { readdirSync,readFileSync } from 'node:fs';
const remoteUrl=process.env.TURSO_DATABASE_URL;
const remoteToken=process.env.TURSO_AUTH_TOKEN;
if(remoteUrl&&!remoteToken&&process.env.NODE_ENV!=='test')throw Error('Configure TURSO_AUTH_TOKEN');
if(remoteUrl&&process.env.NODE_ENV!=='test'&&!/^(libsql|https):\/\//.test(remoteUrl))throw Error('Use a URL Turso com TLS');
if(process.env.REQUIRE_TURSO==='1'&&!remoteUrl)throw Error('Configure TURSO_DATABASE_URL para este ambiente');
const {default:Libsql}=remoteUrl?await import('libsql'):{};
export const db=remoteUrl?new Libsql(remoteUrl,{authToken:remoteToken}):new DatabaseSync(process.env.DATABASE_PATH||'star90.sqlite');
if(remoteUrl&&process.env.PILOT_ONLY==='1')(await import('./star-runtime.js')).claimAgencyDb(db);
if(!remoteUrl)db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000');
db.exec('CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY)');
export const get=(sql,...args)=>db.prepare(sql).get(...args);
export const all=(sql,...args)=>db.prepare(sql).all(...args);
export const run=(sql,...args)=>db.prepare(sql).run(...args);
let transactionActive=false;
export function tx(fn){
 db.exec('BEGIN IMMEDIATE');
 transactionActive=true;
 try { const result=fn(); db.exec('COMMIT'); return result; }
 catch(error){db.exec('ROLLBACK'); throw error;}
 finally{transactionActive=false;}
}
const appliedMigrations=new Set(all('SELECT name FROM migrations').map(row=>row.name));
for(const name of readdirSync(new URL('./migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort()){
 if(appliedMigrations.has(name))continue;
 tx(()=>{
  if(get('SELECT name FROM migrations WHERE name=?',name)) return;
  db.exec(readFileSync(new URL('./migrations/'+name,import.meta.url),'utf8'));
  run('INSERT INTO migrations VALUES(?)',name);
 });
}
const parse=row=>({...row,data:JSON.parse(row.data)});
export const read=(p,k,i='main')=>{const row=get('SELECT * FROM records WHERE project=? AND kind=? AND key=?',p,k,i);return row&&parse(row);};
export const list=(p,k)=>all('SELECT * FROM records WHERE project=? AND kind=? ORDER BY key DESC',p,k).map(parse);
export function save(p,k,i,data,actor){
 const json=JSON.stringify(data);
 const persist=()=>{
  run('INSERT INTO records VALUES(?,?,?,?,1) ON CONFLICT(project,kind,key) DO UPDATE SET data=excluded.data,version=version+1',p,k,i,json);
  run('INSERT INTO history(project,kind,key,data,actor) VALUES(?,?,?,?,?)',p,k,i,json,actor);
 };
 if(transactionActive)persist();
 else tx(persist);
}
export function enqueue(id,p,kind,data){
 run('INSERT OR IGNORE INTO jobs(id,project,kind,data) VALUES(?,?,?,?)',id,p,kind,JSON.stringify(data));
}
