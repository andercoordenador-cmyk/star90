import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const script=readFileSync(new URL('../public/video-room.js',import.meta.url),'utf8');
function loadRoom(){
 const status={textContent:''},retry={hidden:true},listeners={};
 const room={dataset:{token:'mock',room:'example'},removeAttribute(){delete this.dataset.token;}};
 let disposed=0;
 const frame={};
 class Api{
  getIFrame(){return frame;}
  addListener(name,callback){listeners[name]=callback;}
  dispose(){disposed++;}
 }
 const nodes={'video-room':room,'video-room-status':status,'video-room-retry':retry};
 runInNewContext(script,{document:{getElementById:id=>nodes[id]},window:{JitsiMeetExternalAPI:Api,addEventListener(){}}});
 assert.equal(room.dataset.token,undefined);
 return {status,retry,listeners,disposed:()=>disposed};
}
test('preserva o quadro e o erro de uma conexão encerrada antes da entrada',()=>{
 const {status,retry,listeners,disposed}=loadRoom();
 listeners.errorOccurred({error:{name:'conference.authenticationRequired'}});
 listeners.readyToClose();
 assert.match(status.textContent,/conference.authenticationRequired/);
 assert.equal(retry.hidden,false);
 assert.equal(disposed(),0);
});
test('distingue saída voluntária da falha de entrada',()=>{
 const {status,retry,listeners,disposed}=loadRoom();
 listeners.videoConferenceJoined();
 assert.equal(status.textContent,'Você está na sala.');
 listeners.readyToClose();
 assert.equal(status.textContent,'Você saiu da sala.');
 assert.equal(retry.hidden,false);
 assert.equal(disposed(),1);
});

test('identifica falha de autorização sem reproduzir dados dos logs',()=>{
 const {status,retry,listeners}=loadRoom();
 listeners.log({logLevel:'error',args:['Invalid JWT: TOKEN-QUE-NAO-DEVE-APARECER']});
 listeners.readyToClose();
 assert.match(status.textContent,/JaaS recusou a autorização/);
 assert.doesNotMatch(status.textContent,/TOKEN-QUE/);
 assert.equal(retry.hidden,false);
});
