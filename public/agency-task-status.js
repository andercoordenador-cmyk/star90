const agencyTask=document.querySelector('.agency-task');
const agencySidebar=agencyTask?.closest('.admin-shell');
if(agencySidebar&&matchMedia('(max-width: 820px)').matches){
 agencySidebar.classList.add('admin-sidebar-collapsed');
 agencySidebar.querySelector('[data-admin-sidebar-toggle]')?.setAttribute('aria-expanded','false');
}

const agencyStatus=document.querySelector('[data-agency-status]');
if(agencyStatus){
 async function checkAgencyTask(){
  if(!document.hidden){
   try{
    const response=await fetch(agencyStatus.dataset.agencyStatus,{headers:{Accept:'application/json'}});
    if(response.redirected){location.assign(response.url);return;}
    if(response.status===403||response.status===404){location.reload();return;}
    if(response.ok){
     const state=await response.json();
     if(state.pending===false){location.reload();return;}
     if(state.state!==agencyStatus.dataset.state){
      agencyStatus.dataset.state=state.state;
      agencyStatus.textContent=state.status;
      const progress=document.querySelector('[data-agency-progress]');
      if(progress)progress.textContent=state.progress;
      const detail=document.querySelector('[data-agency-processing]');
      if(detail){detail.textContent=state.processing;document.querySelector('[data-agency-started]').textContent=state.startedAt;}
     }
    }
   }catch{
    // A temporary connection error is retried on the next check.
   }
  }
  setTimeout(checkAgencyTask,8000);
 }
 setTimeout(checkAgencyTask,8000);
}
