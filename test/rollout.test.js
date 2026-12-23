import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync,backup} from 'node:sqlite';
import {mkdtempSync,readdirSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';

test('atualiza banco anterior à agência duas vezes e restaura backup independente',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'star90-restore-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const path=join(dir,'pilot.sqlite'),copy=join(dir,'backup.sqlite');
 const db=new DatabaseSync(path);
 db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TABLE migrations(name TEXT PRIMARY KEY)');
 const files=readdirSync('migrations').filter(n=>n.endsWith('.sql')).sort();
 for(const name of files.filter(n=>n<'030.sql'||n==='am-sales-v1.sql')){
  db.exec(readFileSync(join('migrations',name),'utf8'));
  db.prepare('INSERT INTO migrations VALUES(?)').run(name);
 }
 db.exec("INSERT INTO leads(id,data) VALUES('legacy','{}')");
 await backup(db,copy);
 db.close();
 const env={...process.env,DATABASE_PATH:path,TURSO_DATABASE_URL:'',REQUIRE_TURSO:'0',NODE_ENV:'test'};
 for(let i=0;i<2;i++)execFileSync(process.execPath,['--input-type=module','-e',"import './db.js'"],{env});
 const restored=join(dir,'restored.sqlite');
 const source=new DatabaseSync(copy,{readOnly:true});
 await backup(source,restored);
 source.close();
 for(const file of [path,restored]){
  const check=new DatabaseSync(file,{readOnly:true});
  try{
   assert.equal(check.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
   assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(),[]);
   assert.equal(check.prepare('SELECT data FROM leads WHERE id=?').get('legacy').data,'{}');
   assert.equal(!!check.prepare("SELECT 1 FROM sqlite_master WHERE name='marketing_campaigns'").get(),file===path);
   if(file===path)assert.equal(check.prepare('SELECT COUNT(*) AS n FROM migrations').get().n,files.length);
  }finally{check.close()}
 }
});

import {preflight} from '../marketing-preflight.js';
test('pré-verificação não revela credenciais e sinaliza exposição no CRM compartilhado',()=>{
 const grant={workspace:'w',company:'a',email:'admin@example.test'};
 const env={SESSION_SECRET:'s'.repeat(40),APP_URL:'https://example.test',DATABASE_PATH:'/data/db',
  MARKETING_ACCESS:JSON.stringify([grant,{...grant,company:'b'}]),MARKETING_PAUSED:'1'};
 assert.ok(preflight(env).ok);
 const bad=preflight({...env,MARKETING_CAPTURE:'1',MARKETING_IG_PUBLISH:'1',REQUIRE_TURSO:'1'});
 assert.equal(bad.errors.length,3);
 assert.ok(bad.warnings.some(s=>s.includes('workspace')));
 assert.ok(!JSON.stringify(bad).includes(env.SESSION_SECRET));
 assert.ok(!JSON.stringify(bad).includes(grant.email));
 assert.equal(preflight({...env,MARKETING_ACCESS:'{}'}).ok,false);
 assert.equal(preflight({...env,MARKETING_PAUSED:'true'}).ok,false);
});
