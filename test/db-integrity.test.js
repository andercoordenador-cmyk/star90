import {test} from 'node:test';
import assert from 'node:assert/strict';

test('salva o registro e seu histórico na mesma transação',async()=>{
 process.env.DATABASE_PATH=':memory:';
 process.env.TURSO_DATABASE_URL='';
 process.env.REQUIRE_TURSO='0';
 const {db,get,run,save,tx,read}=await import('../db.js');
 run('INSERT INTO projects(id,name) VALUES(?,?)','empresa','Empresa');
 tx(()=>save('empresa','diagnostic','main',{status:'draft'},'consultor'));
 db.exec("CREATE TRIGGER reject_history BEFORE INSERT ON history BEGIN SELECT RAISE(ABORT,'falha simulada'); END");
 assert.throws(()=>save('empresa','diagnostic','main',{status:'submitted'},'consultor'),/falha simulada/);
 assert.equal(read('empresa','diagnostic').data.status,'draft');
 assert.equal(read('empresa','diagnostic').version,1);
 assert.equal(get('SELECT count(*) AS total FROM history WHERE project=?','empresa').total,1);
 db.exec('DROP TRIGGER reject_history');
 save('empresa','diagnostic','main',{status:'submitted'},'consultor');
 assert.equal(read('empresa','diagnostic').version,2);
 assert.equal(get('SELECT count(*) AS total FROM history WHERE project=?','empresa').total,2);
 db.close();
});
