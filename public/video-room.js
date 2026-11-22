const room=document.getElementById('video-room');
const status=document.getElementById('video-room-status');
if(room&&status){
 try{
  const api=new window.JitsiMeetExternalAPI('8x8.vc',{
   roomName:room.dataset.room,jwt:room.dataset.token,parentNode:room,width:'100%',height:'100%',
   configOverwrite:{startWithAudioMuted:true,startWithVideoMuted:true}
  });
  const iframe=api.getIFrame();
  iframe.title='Videochamada incorporada ao STAR 90';
  room.removeAttribute('data-token');
  api.addListener('videoConferenceJoined',()=>{status.textContent='Você está na sala.';});
  api.addListener('readyToClose',()=>{api.dispose();status.textContent='Você saiu da sala.';});
  api.addListener('errorOccurred',()=>{status.textContent='O serviço de vídeo encontrou um problema. Recarregue a página para tentar novamente.';});
  status.textContent='Confira sua câmera e microfone para entrar.';
  window.addEventListener('pagehide',()=>api.dispose(),{once:true});
 }catch{
  room.removeAttribute('data-token');
  status.textContent='Não foi possível carregar a sala. Recarregue a página para tentar novamente.';
 }
}
