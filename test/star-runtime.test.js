import {test} from 'node:test';
import assert from 'node:assert/strict';
import Libsql from 'libsql';
import {storage,claimAgencyDb,agencyFetch} from '../star-runtime.js';
test('agência aceita apenas configuração própria e completa do Turso',()=>{
 assert.equal(storage({TURSO_DATABASE_URL:'libsql://prod.turso.io'}).DATABASE_PATH,':memory:');
 assert.throws(()=>storage({STAR_TURSO_TOKEN:'fixture'}));
 assert.throws(()=>storage({STAR_TURSO_URL:'libsql://test.turso.io'}));
 assert.throws(()=>storage({STAR_TURSO_URL:'libsql://test.turso.io.example.com',STAR_TURSO_TOKEN:'fixture'}));
 assert.equal(storage({STAR_TURSO_URL:'libsql://test.turso.io',STAR_TURSO_TOKEN:'fixture'}).REQUIRE_TURSO,'1');
});
test('libSQL preserva banco externo e aceita reinício do banco exclusivo',()=>{
 const db=new Libsql(':memory:');
 db.exec('CREATE TABLE leads(id TEXT)');
 assert.throws(()=>claimAgencyDb(db),/vazio/);
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table'").get().n,1);
 db.close();
 const next=new Libsql(':memory:');
 claimAgencyDb(next);
 next.exec('CREATE TABLE leads(id TEXT)');
 claimAgencyDb(next);
 next.close();
});
test('radar restringe destinos e bloqueia publicação externa',()=>{
 const send=agencyFetch((url,options)=>options.redirect);
 assert.equal(send('https://trends.google.com/trending/rss?geo=BR'),'error');
 assert.throws(()=>send('https://example.com'));
 assert.throws(()=>send('https://graph.instagram.com/v27.0/me/media_publish',{method:'POST'}));
});
test('aceita a região AWS de São Paulo e rejeita endereços fora do Turso',()=>{
 const url='libsql://star90-agencia-amconsultoria.aws-sa-east-1.turso.io';
 const check=value=>storage({STAR_TURSO_URL:value,STAR_TURSO_TOKEN:'fixture'});
 assert.equal(check(url).TURSO_DATABASE_URL,url);
 for(const suffix of ['.example.org','@example.org','?redirect=1','/outra'])assert.throws(()=>check(url+suffix));
});
