const kanban=document.querySelector('[data-kanban]');
if(kanban)initializeKanban(kanban);

function initializeKanban(root){
 const shell=root.closest('.admin-shell');
 const sidebarToggle=shell?.querySelector('[data-admin-sidebar-toggle]');
 if(sidebarToggle&&matchMedia('(max-width: 820px)').matches){
  shell.classList.add('admin-sidebar-collapsed');
  sidebarToggle.setAttribute('aria-expanded','false');
 }
 const filters=root.querySelector('[data-filter-panel]');
 if(filters){
  const narrow=matchMedia('(max-width: 600px)');
  const updateFilters=()=>{filters.open=!narrow.matches;};
  narrow.addEventListener('change',updateFilters);
  updateFilters();
 }
 const board=root.querySelector('[data-board]');
 if(!board)return;
 const previous=root.querySelector('[data-board-prev]');
 const next=root.querySelector('[data-board-next]');
 function updateBoardNav(){
  previous.disabled=board.scrollLeft<1;
  next.disabled=board.scrollLeft+board.clientWidth>=board.scrollWidth-1;
 }
 const behavior=matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth';
 for(const [button,direction] of [[previous,-1],[next,1]]){
  button.addEventListener('click',()=>board.scrollBy({left:direction*board.clientWidth*.8,behavior}));
 }
 board.addEventListener('scroll',updateBoardNav,{passive:true});
 new ResizeObserver(updateBoardNav).observe(board);
 updateBoardNav();
 let drawer=root.querySelector('[data-lead-drawer]');
 const dialog=root.querySelector('[data-move-dialog]');
 const form=dialog.querySelector('[data-move-form]');
 const error=dialog.querySelector('[data-move-error]');
 const status=root.querySelector('[data-board-status]');
 const readColumns=()=>new Map([...board.querySelectorAll('[data-column]')].map(column=>[column.dataset.column,column]));
 let columns=readColumns();
 const stagePicker=root.querySelector('[data-board-stage]');
 stagePicker?.addEventListener('change',()=>{
  columns.get(stagePicker.value)?.scrollIntoView({block:'nearest',inline:'start',behavior});
 });
 const returnUrl=new URL(location.href);
 const returnLead=returnUrl.searchParams.get('foco');
 if(returnLead&&!drawer){
  returnUrl.searchParams.delete('foco');
  const card=document.getElementById('lead-'+returnLead)?.querySelector('.kb-card-name');
  (card||board).focus();
  history.replaceState(history.state,'',returnUrl);
 }
 const config=id=>JSON.parse(columns.get(id).dataset.stageConfig);
 let drag=null;
 let draggedCard=null;
 let moving=false;
 let moveBeganInDrawer=false;
 let currentLeadId;
 const available=(card,id)=>columns.has(id)&&JSON.parse(card.dataset.options).includes(id);
 function openMove(card,id,origin='kanban'){
  if(!available(card,id)||dialog.open||moving)return;
  const target=config(id);
  const values=JSON.parse(card.dataset.values);
  currentLeadId=card.dataset.card||card.dataset.leadId;
  const action=new URL(card.dataset.moveUrl,location.origin);
  const pageParams=new URLSearchParams(location.search);
  for(const [name,value] of action.searchParams)pageParams.set(name,value);
  form.reset();
  action.search=pageParams;
  form.action=action.href;
  form.elements.version.value=card.dataset.version;
  form.elements.stage.value=id;
  form.elements.origin.value=origin;
  error.textContent='';
  dialog.querySelector('[data-move-caption]').textContent=card.dataset.name+' → '+target.name;
  for(const field of form.querySelectorAll('[data-required]')){
   const key=field.dataset.required;
   const enabled=(key==='reason'&&target.kind==='lost')||(key==='final'&&target.kind==='won')||
    (key==='closed_on'&&target.kind!=='open')||target.required.includes(key);
   field.hidden=!enabled;
   const control=field.querySelector('input,select,textarea');
   control.required=enabled;
   control.disabled=!enabled;
   if(enabled&&Object.hasOwn(values,key))control.value=values[key]??'';
  }
  if(origin==='kanban'&&target.kind==='open'&&!target.required.length){
   void submitMove(status);
   return;
  }
  moveBeganInDrawer=Boolean(drawer?.open);
  if(moveBeganInDrawer)drawer.close();
  dialog.showModal();
 }
 async function post(form,headers={}){
  const response=await fetch(form.action,{method:'POST',headers:{Accept:'application/json',...headers},body:new URLSearchParams(new FormData(form))});
  const result=response.headers.get('Content-Type')?.includes('application/json')?await response.json():{};
  if(!response.ok||response.redirected)throw Error(result.error||'Não foi possível concluir. Verifique sua sessão e tente novamente.');
  return result;
 }
 function updateBoard(update,focusCard=true){
  if(!update||typeof update.columns!=='string'||typeof update.counts!=='string'||typeof update.summary!=='string'||
   (drawer&&!update.drawer))return false;
  const scrollLeft=board.scrollLeft;
  const scrollTop=board.scrollTop;
  const priorities=root.querySelector('[data-kanban-summary]');
  const priorityScroll=priorities.querySelector('.kb-priorities')?.scrollLeft||0;
  board.innerHTML=update.columns;
  columns=readColumns();
  board.scrollTo({left:scrollLeft,top:scrollTop,behavior:'instant'});
  updateBoardNav();
  root.querySelector('[data-board-counts]').textContent=update.counts;
  priorities.innerHTML=update.summary;
  priorities.querySelector('.kb-priorities')?.scrollTo({left:priorityScroll,behavior:'instant'});
  moveBeganInDrawer=false;
  if(dialog.open)dialog.close();
  if(drawer){
   const drawerTop=drawer.scrollTop;
   const template=document.createElement('template');
   template.innerHTML=update.drawer;
   const refreshed=template.content.firstElementChild;
   drawer.replaceWith(refreshed);
   drawer=refreshed;
   initializeDrawer(drawer);
   drawer.scrollTop=drawerTop;
  }else if(focusCard){
   (board.querySelector('[data-card="'+CSS.escape(currentLeadId)+'"] .kb-card-name')||board).focus({preventScroll:true});
  }
  return true;
 }
 if(root.hasAttribute('data-sdr-live')){
  let refreshInProgress=false,lastRefresh='';
  const canRefresh=()=>!document.hidden&&!drawer&&!dialog.open&&!moving&&!drag&&
   !root.contains(document.activeElement)&&!board.querySelector('details[open]');
  setInterval(async()=>{
   if(refreshInProgress||!canRefresh())return;
   refreshInProgress=true;
   try{
    const response=await fetch(location.href,{headers:{'X-Star90-Kanban':'refresh'},signal:AbortSignal.timeout(6000)});
    if(!response.ok||response.redirected||!response.headers.get('Content-Type')?.includes('application/json'))return;
    const payload=await response.text();
    if(payload!==lastRefresh&&canRefresh()&&updateBoard(JSON.parse(payload),false))lastRefresh=payload;
   }catch{}finally{refreshInProgress=false;}
  },12000);
 }
 async function submitMove(feedback){
  if(moving)return;
  moving=true;
  const submit=form.querySelector('[type=submit],button:not([type])');
  submit.disabled=true;
  feedback.textContent='Salvando mudança…';
  try{
   const result=await post(form,{'X-Star90-Kanban':'board'});
   feedback.textContent='A etapa foi salva. Atualize a página para conferir o quadro.';
   try{
    if(updateBoard(result.board)){
     status.textContent=result.message;
     const drawerStatus=drawer?.querySelector('[data-drawer-status]');
     if(drawerStatus)drawerStatus.textContent=result.message;
    }
   }catch{
    status.textContent='A etapa foi salva. Atualize a página para conferir o quadro.';
   }
  }catch(problem){
   feedback.textContent=problem.message+' O quadro manteve o card na coluna original.';
  }finally{
   moving=false;
   submit.disabled=false;
  }
 }
 form.addEventListener('submit',event=>{event.preventDefault();void submitMove(error);});
 dialog.addEventListener('cancel',event=>{if(moving)event.preventDefault();});
 dialog.addEventListener('close',()=>{if(moveBeganInDrawer&&!drawer.open)drawer.showModal();});
 dialog.querySelector('[data-cancel-move]').addEventListener('click',()=>{if(!moving)dialog.close();});
 board.addEventListener('click',event=>{
  const stage=event.target.closest('[data-move-to]');
  if(stage){
   stage.closest('details').open=false;
   openMove(stage.closest('[data-card]'),stage.dataset.moveTo);
  }
 });
 board.addEventListener('click',event=>{
  if(draggedCard&&event.detail&&event.target.closest('.kb-card-name')&&event.target.closest('[data-card]')===draggedCard){
   event.preventDefault();
   event.stopImmediatePropagation();
  }
 },true);

 function highlight(column){
  if(drag.target===column)return;
  drag.target?.classList.remove('kb-drop-target');
  drag.target=column;
  column?.classList.add('kb-drop-target');
 }
 function updateTarget(){
  if(!drag?.active)return;
  const next=document.elementFromPoint(drag.x,drag.y)?.closest('[data-column]');
  highlight(next&&drag.destinations.has(next.dataset.column)?next:null);
 }
 function autoScroll(){
  if(!drag?.active)return;
  const box=board.getBoundingClientRect();
  if(drag.y>=box.top&&drag.y<=box.bottom){
   if(drag.x<box.left+38)board.scrollLeft-=12;
   if(drag.x>box.right-38)board.scrollLeft+=12;
  }
  if(drag.y<32)window.scrollBy(0,-12);
  if(drag.y>innerHeight-32)window.scrollBy(0,12);
  updateTarget();
  drag.frame=requestAnimationFrame(autoScroll);
 }
 board.addEventListener('pointerdown',event=>{
  const card=event.target.closest('[data-card][data-draggable]');
  if(!event.isPrimary||event.button!==0)return;
  draggedCard=null;
  if(!card||event.target.closest('.kb-card-tools')||drag||moving)return;
  drag={card,pointer:event.pointerId,x:event.clientX,y:event.clientY,
   initialX:event.clientX,initialY:event.clientY,target:null,active:false,frame:null,
   destinations:new Set(JSON.parse(card.dataset.options))};
 });
 window.addEventListener('pointermove',event=>{
  if(!drag||drag.pointer!==event.pointerId)return;
  drag.x=event.clientX;
  drag.y=event.clientY;
  if(!drag.active&&Math.hypot(drag.x-drag.initialX,drag.y-drag.initialY)>8){
   drag.active=true;
   drag.card.setPointerCapture(event.pointerId);
   drag.card.classList.add('kb-dragging');
   status.textContent='Escolha uma coluna de destino.';
   autoScroll();
  }
  updateTarget();
 });
 function stopDrag(event){
  if(!drag||drag.pointer!==event.pointerId)return;
  if(event.type==='lostpointercapture'&&event.target!==drag.card)return;
  if(event.type==='pointerup'&&drag.active){
   drag.x=event.clientX;
   drag.y=event.clientY;
   updateTarget();
  }
  const {card,target,active,frame}=drag;
  drag=null;
  if(!active)return;
  cancelAnimationFrame(frame);
  card.classList.remove('kb-dragging');
  target?.classList.remove('kb-drop-target');
  status.textContent='';
  draggedCard=card;
  if(event.type==='pointerup'&&target)openMove(card,target.dataset.column);
 }
 for(const event of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(event,stopDrag);

 const rulePicker=root.querySelector('[data-requirement-stage]');
 rulePicker?.addEventListener('change',()=>{
  const required=rulePicker.value?config(rulePicker.value).required:[];
  for(const check of rulePicker.form.querySelectorAll('[name=required]'))check.checked=required.includes(check.value);
 });
 function initializeDrawer(drawer){
  drawer.removeAttribute('open');
  drawer.showModal();
  drawer.addEventListener('cancel',event=>{
   event.preventDefault();
   window.location.assign(drawer.querySelector('.kb-dialog-head a').href);
  });
  const aiForm=drawer.querySelector('.kb-ai-form');
  const aiButton=aiForm.querySelector('button');
  const aiStatus=drawer.querySelector('[data-ai-status]');
  const aiMove=drawer.querySelector('[data-ai-move]');
  let stage=null;
  aiForm.addEventListener('submit',async event=>{
   event.preventDefault();
   aiButton.disabled=true;
   aiMove.hidden=true;
   aiStatus.textContent='Consultando os registros do lead…';
   try{
    const result=await post(aiForm);
    for(const field of ['source','summary','next'])drawer.querySelector('[data-ai-'+field+']').textContent=result[field]||'';
    drawer.querySelector('[data-ai-gaps]').textContent=result.gaps?.length?'Dados a registrar: '+result.gaps.join(', ')+'.':'';
    for(const channel of ['whatsapp','email'])drawer.querySelector('[data-draft="'+channel+'"]').value=result[channel]||'';
    drawer.querySelector('[data-ai-output]').hidden=false;
    stage=result.stage;
    aiMove.hidden=!stage||!available(drawer,stage);
    if(!aiMove.hidden)aiMove.textContent='Revisar mudança para '+config(stage).name;
    aiStatus.textContent='Sugestões prontas para revisão.';
   }catch(problem){aiStatus.textContent=problem.message;}
   finally{aiButton.disabled=false;}
  });
  aiMove.addEventListener('click',()=>{if(stage)openMove(drawer,stage,'assistant');});
  drawer.addEventListener('click',async event=>{
   const target=event.target.closest('[data-draft-target]');
   if(target){
    const channel=target.dataset.draftTarget;
    const address=target.dataset.address;
    const draft=drawer.querySelector('[data-draft="'+channel+'"]').value.trim();
    if(!draft)return;
    if(channel==='whatsapp'){
     window.open('https://wa.me/'+address+'?text='+encodeURIComponent(draft),'_blank','noopener,noreferrer');
    }else{
     const subject=/^Assunto:[ \t]*([^\n]*)[\n]*/i.exec(draft);
     const recipient=encodeURIComponent(address).replace('%40','@');
     const query='subject='+encodeURIComponent(subject?.[1]||'Contato STAR 90')+'&body='+encodeURIComponent(subject?draft.slice(subject[0].length):draft);
     window.location.href='mailto:'+recipient+'?'+query;
    }
    return;
   }
   const button=event.target.closest('[data-copy-draft]');
   if(!button)return;
   const textarea=drawer.querySelector('[data-draft="'+button.dataset.copyDraft+'"]');
   const feedback=drawer.querySelector('[data-copy-status]');
   try{
    await navigator.clipboard.writeText(textarea.value);
    feedback.textContent='Rascunho copiado.';
   }catch{
    textarea.select();
    feedback.textContent='Selecione o texto e copie pelo navegador.';
   }
  });
 }
 if(drawer)initializeDrawer(drawer);
 const question=root.querySelector('.kb-question');
 question?.addEventListener('submit',async event=>{
  event.preventDefault();
  const button=question.querySelector('button');
  const feedback=root.querySelector('[data-question-status]');
  const output=root.querySelector('[data-question-result]');
  const link=root.querySelector('[data-question-link]');
  feedback.textContent='Consultando os indicadores…';
  button.disabled=true;
  output.textContent='';
  link.hidden=true;
  try{
   const result=await post(question);
   output.textContent=[result.message,result.answer].filter(Boolean).join('\n');
   link.href=result.link;
   link.hidden=false;
   feedback.textContent='';
  }catch(problem){feedback.textContent=problem.message;}
  finally{button.disabled=false;}
 });
}
