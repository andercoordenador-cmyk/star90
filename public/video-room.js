const room=document.getElementById('video-room');
const status=document.getElementById('video-room-status');
const retry=document.getElementById('video-room-retry');

function connectRoom(releaseSeat){
 const recordingIndicator=document.getElementById('video-recording-status');
 const recordButton=document.getElementById('video-record');
 const exitButton=document.getElementById('video-exit');
 const exitDialog=document.getElementById('video-exit-dialog');
 const host=room.dataset.host==='true';
 let recording=false;
 let recordingRequested=false;
 let autoAttempted=false;
 let recordTimer;
 let exitTimer;
 let statusTimer;
 let seatTimer;
 let monitoring=Boolean(room.dataset.roomStatus);
 let roomEnded=false;
 let endConfirmed=false;
 let ending=false;
 let joined=false;
 let failure='';
 function showFailure(message){
  failure=message;
  status.textContent=message;
  retry.hidden=false;
 }
 try{
  const api=new window.JitsiMeetExternalAPI('8x8.vc',{
   roomName:room.dataset.room,jwt:room.dataset.token,parentNode:room,width:'100%',height:'100%',
   configOverwrite:{startWithAudioMuted:true,startWithVideoMuted:true,disableDeepLinking:true,apiLogLevels:['error','warn'],
    ...(room.dataset.branding?{dynamicBrandingUrl:room.dataset.branding,defaultLogoUrl:room.dataset.brandLogo}:{}),
    ...(host?{buttonsWithNotifyClick:[{key:'hangup',preventExecution:true},{key:'end-meeting',preventExecution:true}]}:{})}
  });
  api.getIFrame().title='Sala de vídeo da AM Consultoria';
  status.textContent='Use o quadro acima para conferir a câmera e entrar.';
  function stopMonitoring(){
   monitoring=false;
   if(statusTimer!==undefined)window.clearTimeout(statusTimer);
   if(seatTimer!==undefined)window.clearTimeout(seatTimer);
  }
  function showEnded(message='A reunião foi encerrada para todos.',canRetry=false){
   if(roomEnded)return;
   roomEnded=true;
   joined=false;
   stopMonitoring();
   if(recordButton)recordButton.disabled=true;
   if(exitButton)exitButton.disabled=true;
   if(recordingIndicator)recordingIndicator.hidden=true;
   if(exitDialog?.open)exitDialog.close();
   if(recordTimer!==undefined)window.clearTimeout(recordTimer);
   if(exitTimer!==undefined)window.clearTimeout(exitTimer);
   retry.hidden=!canRetry;
   api.dispose();
   releaseSeat();
   status.textContent=message;
  }
  const seatLost=()=>showEnded('Sua reserva expirou. Tente entrar novamente.',true);
  function watchSeat(lifetime){
   if(!Number.isFinite(lifetime)||lifetime<=0)return;
   if(seatTimer!==undefined)window.clearTimeout(seatTimer);
   seatTimer=window.setTimeout(seatLost,Math.max(0,lifetime-8000));
  }
  watchSeat(Number(room.dataset.seatLifetime));
  async function checkRoom(){
   if(!monitoring)return;
   try{
    const response=await fetch(room.dataset.roomStatus,{cache:'no-store'});
    if(!monitoring)return;
    if(response.status===410){showEnded();return;}
    if([404,409].includes(response.status)){seatLost();return;}
    if(response.status===204)watchSeat(Number(response.headers.get('X-Video-Seat-Lifetime')));
   }catch{
    // A temporary connection failure does not end the meeting.
   }
   if(monitoring)statusTimer=window.setTimeout(checkRoom,8000);
  }
  if(monitoring)checkRoom();
  function requestRecording(){
   if(!host||!joined||ending||recordingRequested)return;
   autoAttempted=true;
   recordingRequested=true;
   if(recordButton)recordButton.disabled=true;
   status.textContent=recording?'Encerrando gravação…':'Solicitando gravação…';
   try{
    if(recording)api.executeCommand('stopRecording','file');
    else api.executeCommand('startRecording',{mode:'file'});
   }catch{
    recordingRequested=false;
    if(recordButton)recordButton.disabled=!joined;
    status.textContent='Não foi possível solicitar a gravação ao serviço de vídeo.';
    return;
   }
   if(recordingRequested)recordTimer=window.setTimeout(()=>{
    recordingRequested=false;
    if(recordButton)recordButton.disabled=!joined;
    status.textContent='O serviço de vídeo ainda não confirmou a gravação. Confira se ela está habilitada no JaaS.';
   },15000);
  }
  function startWhenReady(){
   if(host&&joined&&!recording&&!autoAttempted&&api.getNumberOfParticipants?.()>=2)requestRecording();
  }
  api.addListener('videoConferenceJoined',()=>{
   joined=true;
   failure='';
   retry.hidden=true;
   status.textContent='Você está na sala.';
   if(recordButton)recordButton.disabled=false;
   if(exitButton)exitButton.disabled=false;
   startWhenReady();
  });
  api.addListener('participantJoined',startWhenReady);
  api.addListener('recordingStatusChanged',event=>{
   if(event?.mode!=='file')return;
   window.clearTimeout(recordTimer);
   recordingRequested=false;
   if(event.error){
    status.textContent='O serviço de vídeo não conseguiu alterar a gravação.';
   }else if(typeof event.on==='boolean'){
    recording=event.on;
    if(recording)autoAttempted=true;
    if(recordingIndicator)recordingIndicator.hidden=!recording;
    status.textContent=recording?'Gravação em andamento.':'Gravação encerrada.';
   }
   if(recordButton){
    recordButton.disabled=!joined;
    recordButton.textContent=recording?'Parar gravação':'Iniciar gravação';
   }
  });
  recordButton?.addEventListener('click',requestRecording);
  const openExit=()=>{
   if(joined&&!ending&&exitDialog&&!exitDialog.open){
    exitDialog.returnValue='';
    exitDialog.showModal();
   }
  };
  exitButton?.addEventListener('click',openExit);
  if(host)api.addListener('toolbarButtonClicked',event=>{
   if(['hangup','end-meeting'].includes(event?.key))openExit();
  });
  exitDialog?.addEventListener('close',async()=>{
   if(!joined||ending)return;
   const choice=exitDialog.returnValue;
   if(!['leave','end'].includes(choice))return;
   exitButton.disabled=true;
   if(choice==='end'&&exitDialog.dataset?.endUrl){
    ending=true;
    try{
     const response=await fetch(exitDialog.dataset.endUrl,{
      method:'POST',
      headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({_csrf:exitDialog.dataset.csrf,room:exitDialog.dataset.room})
     });
     if(response.status!==204)throw Error('room close');
    }catch{
     ending=false;
     exitButton.disabled=!joined;
     status.textContent='Não foi possível encerrar para todos. Tente novamente.';
     return;
    }
    endConfirmed=true;
    if(!joined){showEnded();return;}
    try{api.executeCommand('endConference');}catch{
     showEnded();
    }
    if(!roomEnded)exitTimer=window.setTimeout(showEnded,1500);
    return;
   }
   api.executeCommand(choice==='end'?'endConference':'hangup');
   exitTimer=window.setTimeout(()=>{
    exitButton.disabled=!joined;
    status.textContent='O serviço de vídeo ainda não confirmou a saída.';
   },10000);
  });
  api.addListener('errorOccurred',event=>{
   const code=[event?.error?.name,event?.name,event?.error?.type,event?.type].find(value=>
    typeof value==='string'&&/^[a-z][a-z._-]{2,80}$/i.test(value)
   );
   showFailure(code?'O serviço de vídeo informou: '+code+'.':'O serviço de vídeo apresentou um erro. Confira o aviso no quadro.');
  });
  api.addListener('log',event=>{
   if(joined)return;
   const logs=Array.isArray(event?.args)?event.args:event?.args?[event.args]:[];
   const message=logs.filter(item=>typeof item==='string').join(' ').slice(0,3000);
   if(/(?:jwt|token|signature|public key).{0,70}(?:invalid|expired|missing|not found|verification fail)|(?:invalid|expired|missing).{0,50}(?:jwt|signature|token)|not[- ]authorized|authentication required/i.test(message)){
    showFailure('O JaaS recusou a autorização da sala. Confira se o ID e a chave privada no Render pertencem ao mesmo par gerado no JaaS.');
   }else if(/(?:missing|invalid).{0,50}(?:app id|tenant)|(?:tenant|application).{0,50}not found/i.test(message)){
    showFailure('O JaaS não reconheceu o aplicativo de vídeo. Confira o JAAS_APP_ID no Render.');
   }
  });
  api.addListener('cameraError',()=>{
   if(!failure)showFailure('A câmera não ficou disponível. Confira a permissão do navegador e se outro aplicativo está usando a câmera.');
  });
  api.addListener('micError',()=>{
   if(!failure)showFailure('O microfone não ficou disponível. Confira a permissão do navegador.');
  });
  api.addListener('readyToClose',()=>{
   if(roomEnded)return;
   if(endConfirmed){showEnded();return;}
   if(!joined){
    if(!failure)showFailure('A conexão foi encerrada antes da entrada. O serviço de vídeo não informou o motivo. Confira a configuração do aplicativo e da chave no painel JaaS.');
    return;
   }
   joined=false;
   stopMonitoring();
   if(recordButton)recordButton.disabled=true;
   if(exitButton)exitButton.disabled=true;
   if(recordingIndicator)recordingIndicator.hidden=true;
   if(recordTimer!==undefined)window.clearTimeout(recordTimer);
   if(exitTimer!==undefined)window.clearTimeout(exitTimer);
   api.dispose();
   releaseSeat();
   if(!failure)status.textContent='Você saiu da sala.';
   retry.hidden=false;
  });
  window.addEventListener('pagehide',()=>{stopMonitoring();if(!roomEnded)api.dispose();releaseSeat();},{once:true});
 }catch{
  releaseSeat();
  showFailure('O componente de vídeo não carregou. Verifique sua conexão e tente novamente.');
 }finally{
  room.removeAttribute('data-token');
 }
}

if(room&&status&&retry){
 const cannotJoin=message=>{
  room.removeAttribute('data-token');
  status.textContent=message;
  retry.hidden=false;
 };
 if(!room.dataset.seatLifetime){
  connectRoom(()=>{});
 }else if(!navigator.locks){
  cannotJoin('Use um navegador atualizado para entrar na sala de vídeo.');
 }else{
  navigator.locks.request('star90-video:'+room.dataset.room,{ifAvailable:true},lock=>{
   if(!lock){
    cannotJoin('Esta sala já está aberta em outra aba. Volte para a aba da chamada.');
    return;
   }
   return new Promise(resolve=>connectRoom(resolve));
  }).catch(()=>cannotJoin('Não foi possível reservar esta aba. Tente entrar novamente.'));
 }
}
