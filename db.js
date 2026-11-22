import { DatabaseSync } from 'node:sqlite';
import { readdirSync,readFileSync } from 'node:fs';
export const db=new DatabaseSync(process.env.DATABASE_PATH || 'star90.sqlite');
db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY)');
export const get=(sql,...args)=>db.prepare(sql).get(...args);
export const all=(sql,...args)=>db.prepare(sql).all(...args);
export const run=(sql,...args)=>db.prepare(sql).run(...args);
export function tx(fn){
 db.exec('BEGIN IMMEDIATE');
 try { const result=fn(); db.exec('COMMIT'); return result; }
 catch(error){db.exec('ROLLBACK'); throw error;}
}
for(const name of readdirSync(new URL('./migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort()){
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
 run('INSERT INTO records VALUES(?,?,?,?,1) ON CONFLICT(project,kind,key) DO UPDATE SET data=excluded.data,version=version+1',p,k,i,json);
 run('INSERT INTO history(project,kind,key,data,actor) VALUES(?,?,?,?,?)',p,k,i,json,actor);
}
export function enqueue(id,p,kind,data){
 run('INSERT OR IGNORE INTO jobs(id,project,kind,data) VALUES(?,?,?,?)',id,p,kind,JSON.stringify(data));
}
