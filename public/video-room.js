const room=document.getElementById('video-room');
const status=document.getElementById('video-room-status');
const retry=document.getElementById('video-room-retry');

if(room&&status&&retry){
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
   configOverwrite:{startWithAudioMuted:true,startWithVideoMuted:true,disableDeepLinking:true,apiLogLevels:['error','warn']}
  });
  api.getIFrame().title='Videochamada incorporada ao STAR 90';
  status.textContent='Use o quadro acima para conferir a câmera e entrar.';
  api.addListener('videoConferenceJoined',()=>{
   joined=true;
   failure='';
   retry.hidden=true;
   status.textContent='Você está na sala.';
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
   if(!joined){
    if(!failure)showFailure('A conexão foi encerrada antes da entrada. O serviço de vídeo não informou o motivo. Confira a configuração do aplicativo e da chave no painel JaaS.');
    return;
   }
   api.dispose();
   if(!failure)status.textContent='Você saiu da sala.';
   retry.hidden=false;
  });
  window.addEventListener('pagehide',()=>api.dispose(),{once:true});
 }catch{
  showFailure('O componente de vídeo não carregou. Verifique sua conexão e tente novamente.');
 }finally{
  room.removeAttribute('data-token');
 }
}
