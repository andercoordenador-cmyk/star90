const searchForm=document.querySelector('.outbound-search');
if(searchForm){
 const google=searchForm.querySelector('[data-outbound-google]');
 const maps=searchForm.querySelector('[data-outbound-maps]');
 const submit=searchForm.querySelector('button');
 const progress=searchForm.querySelector('[data-outbound-progress]');
 const initiallyDisabled=submit.disabled;
 function updateLinks(){
  const values=new FormData(searchForm);
  const query=[values.get('segment'),values.get('region')].filter(Boolean).join(' ');
  google.href=query?'https://www.google.com/search?q='+encodeURIComponent(query):'https://www.google.com/';
  maps.href=query?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(query):'https://www.google.com/maps';
 }
 searchForm.addEventListener('input',updateLinks);
 searchForm.addEventListener('submit',event=>{
  if(submit.disabled){event.preventDefault();return;}
  submit.disabled=true;
  progress.hidden=false;
 });
 window.addEventListener('pageshow',()=>{
  submit.disabled=initiallyDisabled;
  progress.hidden=true;
  updateLinks();
  if(location.hash==='#cadastro-prospeccao')document.querySelector('#cadastro-prospeccao').open=true;
 });
}
