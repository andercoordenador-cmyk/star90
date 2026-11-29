import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const script=readFileSync(new URL('../public/video-room.js',import.meta.url),'utf8');
function loadRoom(host=false,initialParticipants=1,seatLock){
 const status={textContent:''},retry={hidden:true},listeners={};
 const room={dataset:{token:'mock',room:'example',host:String(host),...(seatLock===undefined?{}:{seatLifetime:'120000'})},removeAttribute(){delete this.dataset.token;}};
 let participants=initialParticipants;
 let disposed=0;
 const frame={},commands=[];
 const control=()=>({disabled:true,events:{},addEventListener(name,callback){this.events[name]=callback;}});
 const indicator={hidden:true};
 const record=control(),exit=control();
 const dialog={...control(),open:false,showModal(){this.open=true;}};

 class Api{
  getIFrame(){return frame;}
  getNumberOfParticipants(){return participants;}
  addListener(name,callback){listeners[name]=callback;}
  dispose(){disposed++;}
  executeCommand(...args){commands.push(args);}
 }
 const nodes={'video-room':room,'video-room-status':status,'video-room-retry':retry,'video-recording-status':indicator};
 if(host)Object.assign(nodes,{'video-record':record,'video-exit':exit,'video-exit-dialog':dialog});
 runInNewContext(script,{navigator:{locks:{request(_name,_options,callback){return Promise.resolve(callback(seatLock));}}},document:{getElementById:id=>nodes[id]},window:{JitsiMeetExternalAPI:Api,addEventListener(){},setTimeout(){return 1;},clearTimeout(){}}});
 assert.equal(room.dataset.token,undefined);
 return {status,retry,listeners,disposed:()=>disposed,commands,record,exit,dialog,indicator,
  participantJoined(){participants++;listeners.participantJoined();}};
}
test('grava uma vez quando entra a segunda pessoa e preserva a parada manual',()=>{
 const {listeners,commands,participantJoined,record}=loadRoom(true);
 listeners.videoConferenceJoined();
 assert.equal(commands.length,0);
 participantJoined();
 assert.equal(commands.length,1);
 participantJoined();
 participantJoined();
 assert.equal(commands.length,1);
 assert.equal(commands[0][0],'startRecording');
 assert.deepEqual({...commands[0][1]},{mode:'file'});
 listeners.recordingStatusChanged({mode:'file',on:true});
 record.events.click();
 listeners.recordingStatusChanged({mode:'file',on:false});
 assert.deepEqual(commands[1],['stopRecording','file']);
 assert.equal(commands.length,2);
});
test('inicia se o consultor chegar por último e nunca inicia como convidado',()=>{
 const {listeners,commands}=loadRoom(true,2);
 listeners.videoConferenceJoined();
 assert.equal(commands.length,1);
 const guest=loadRoom(false,2);
 guest.listeners.videoConferenceJoined();
 guest.participantJoined();
 assert.equal(guest.commands.length,0);
});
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

test('mostra gravação só após confirmação e distingue as duas opções de saída',()=>{
 const {listeners,commands,record,exit,dialog,indicator}=loadRoom(true);
 listeners.videoConferenceJoined();
 record.events.click();
 assert.equal(commands[0][0],'startRecording');
 assert.equal(commands[0][1].mode,'file');
 assert.equal(indicator.hidden,true);
 listeners.recordingStatusChanged({mode:'file',on:true});
 assert.equal(indicator.hidden,false);
 record.events.click();
 assert.deepEqual(commands[1],['stopRecording','file']);
 listeners.recordingStatusChanged({mode:'file',on:false});
 assert.equal(indicator.hidden,true);
 exit.events.click();
 assert.equal(dialog.open,true);
 dialog.returnValue='leave';
 dialog.events.close();
 assert.deepEqual(commands[2],['hangup']);
 dialog.open=false;
 listeners.toolbarButtonClicked({key:'hangup'});
 assert.equal(dialog.open,true);
 dialog.returnValue='end';
 dialog.events.close();
 assert.deepEqual(commands[3],['endConference']);
});

test('bloqueia a segunda aba da mesma sessão e permite uma aba com a vaga',()=>{
 const blocked=loadRoom(false,1,null);
 assert.match(blocked.status.textContent,/já está aberta em outra aba/);
 assert.equal(blocked.retry.hidden,false);
 assert.equal(blocked.listeners.videoConferenceJoined,undefined);
 const admitted=loadRoom(false,1,{});
 admitted.listeners.videoConferenceJoined();
 assert.equal(admitted.status.textContent,'Você está na sala.');
});
