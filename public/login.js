const stage=document.querySelector('.login-scene');

if(stage){
 const motionButton=stage.querySelector('[data-motion-toggle]');
 const preference=window.matchMedia('(prefers-reduced-motion: reduce)');

 function setPaused(paused){
  stage.dataset.motionPaused=String(paused);
  motionButton.setAttribute('aria-pressed',String(paused));
  motionButton.textContent=paused?'Reproduzir movimento':'Pausar movimento';
  motionButton.setAttribute('aria-label',motionButton.textContent);
 }

 setPaused(preference.matches);
 motionButton.hidden=false;
 motionButton.addEventListener('click',()=>setPaused(stage.dataset.motionPaused!=='true'));
 preference.addEventListener('change',event=>setPaused(event.matches));

 const password=stage.querySelector('#login-password');
 const passwordButton=stage.querySelector('[data-password-toggle]');
 passwordButton.hidden=false;
 passwordButton.setAttribute('aria-label','Mostrar senha');
 passwordButton.setAttribute('aria-pressed','false');
 passwordButton.addEventListener('click',()=>{
  const shown=password.type==='password';
  password.type=shown?'text':'password';
  passwordButton.textContent=shown?'Ocultar':'Mostrar';
  passwordButton.setAttribute('aria-label',shown?'Ocultar senha':'Mostrar senha');
  passwordButton.setAttribute('aria-pressed',String(shown));
 });
}
