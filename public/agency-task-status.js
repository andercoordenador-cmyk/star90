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
     if(state.status!==agencyStatus.textContent)agencyStatus.textContent=state.status;
    }
   }catch{
    // A temporary connection error is retried on the next check.
   }
  }
  setTimeout(checkAgencyTask,4000);
 }
 setTimeout(checkAgencyTask,4000);
}
