import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';

test('diagnostica configuração JaaS sem expor valores e aceita PEM com quebras normalizadas',async()=>{
 process.env.DATABASE_PATH=':memory:';
 delete process.env.TURSO_DATABASE_URL;
 delete process.env.REQUIRE_TURSO;
 const {videoConfiguration}=await import('../video.js');
 assert.equal(videoConfiguration({}).issues.length,3);
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const pem=privateKey.export({type:'pkcs8',format:'pem'});
 const app='vpaas-magic-cookie-test';
 const settings={JAAS_APP_ID:' '+app+' ',JAAS_KEY_ID:'test-key',JAAS_PRIVATE_KEY:pem};
 for(const value of [pem,pem.replace(/\n/g,'\\n'),pem.replace(/\n/g,' ')]){
  assert.equal(videoConfiguration({...settings,JAAS_PRIVATE_KEY:value}).config.kid,app+'/test-key');
 }
 const bad=videoConfiguration({...settings,JAAS_KEY_ID:'another-app/wrong',JAAS_PRIVATE_KEY:'not-a-private-key'});
 assert.equal(bad.config,null);
 assert.match(bad.issues.join(' '),/JAAS_KEY_ID/);
 assert.match(bad.issues.join(' '),/JAAS_PRIVATE_KEY/);
 assert.doesNotMatch(bad.issues.join(' '),/another-app|not-a-private-key/);
});
