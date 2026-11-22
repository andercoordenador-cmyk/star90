import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('agendador deduplica pautas, lembretes e devolutivas e respeita a pausa',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'star90-worker-'));
 process.env.DATABASE_PATH=join(dir,'worker.sqlite');
 delete process.env.SMTP_URL;
 const {db,run,get,save,tx}=await import('../db.js');
 const {tick}=await import('../worker.js');
 const {today,milestone}=await import('../method.js');
 t.after(async()=>{db.close();await rm(dir,{recursive:true,force:true});});
 const date=today();
 const start=milestone(date,-31);
 run('INSERT INTO projects(id,name,start) VALUES(?,?,?)','active','Ativo',start);
 run('INSERT INTO projects(id,name,start,paused) VALUES(?,?,?,1)','paused','Pausado',start);
 tx(()=>save('active','sheet4','revisao',{values:[date,'Gestor','Indicador'],actions:[{code:'T-01',due:date,action:'Revisar escopo',owner:'Gestor',done:false}]},'teste'));
 await tick();
 await tick();
 assert.equal(get("SELECT count(*) AS n FROM jobs WHERE project='active'").n,3);
 assert.equal(get("SELECT count(*) AS n FROM jobs WHERE project='paused'").n,0);
 assert.equal(get("SELECT count(*) AS n FROM jobs WHERE status='done'").n,3);
 assert.equal(get("SELECT count(*) AS n FROM records WHERE kind='weeklyDraft'").n,1);
 assert.equal(get("SELECT count(*) AS n FROM records WHERE kind='milestoneDraft'").n,1);
 assert.equal(get("SELECT count(*) AS n FROM records WHERE kind='milestone'").n,0);
});
