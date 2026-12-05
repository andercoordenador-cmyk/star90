function updateSearchLinks(container){
 const google=container.querySelector('[data-outbound-google]');
 const maps=container.querySelector('[data-outbound-maps]');
 if(!google||!maps)return;
 const query=[...container.querySelectorAll('input[name="segment"], input[name="region"]')].map(input=>input.value.trim()).filter(Boolean).join(' ');
 google.href=query?'https://www.google.com/search?q='+encodeURIComponent(query):'https://www.google.com/';
 maps.href=query?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(query):'https://www.google.com/maps';
}

const searchForm=document.querySelector('.outbound-search');
if(searchForm){
 const submit=searchForm.querySelector('button[type="submit"]');
 const progress=searchForm.querySelector('[data-outbound-progress]');
 const initiallyDisabled=submit.disabled;
 searchForm.addEventListener('input',()=>updateSearchLinks(searchForm));
 searchForm.querySelectorAll('[data-catalog-segment]').forEach(option=>{
  option.addEventListener('click',()=>{
   searchForm.elements.segment.value=option.dataset.catalogSegment;
   searchForm.elements.region.value=option.dataset.catalogRegion;
   updateSearchLinks(searchForm);
   if(!submit.disabled)submit.focus();
  });
 });
 searchForm.addEventListener('submit',event=>{
  if(submit.disabled){event.preventDefault();return;}
  submit.disabled=true;
  progress.hidden=false;
 });
 window.addEventListener('pageshow',()=>{
  submit.disabled=initiallyDisabled;
  progress.hidden=true;
  updateSearchLinks(searchForm);
  if(location.hash==='#cadastro-prospeccao')document.querySelector('#cadastro-prospeccao').open=true;
  if(location.hash==='#resultados')document.querySelector('#resultados')?.focus({preventScroll:true});
 });
}
const shortcuts=document.querySelector('[data-outbound-web-links]');
shortcuts?.addEventListener('input',()=>updateSearchLinks(shortcuts));

document.querySelector('a[href="#outbound-channel"]')?.addEventListener('click',()=>{
 const field=document.querySelector('#outbound-channel');
 field.closest('details').open=true;
 field.querySelector('input').focus({preventScroll:true});
});
