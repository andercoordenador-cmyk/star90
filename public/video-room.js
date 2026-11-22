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
   configOverwrite:{startWithAudioMuted:true,startWithVideoMuted:true,disableDeepLinking:true}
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
  api.addListener('readyToClose',()=>{
   if(!joined){
    if(!failure)showFailure('A conexão foi encerrada antes da entrada. Confira o aviso do serviço de vídeo no quadro.');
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
