const timezone='America/Sao_Paulo';
const dateFormat=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'});
const hourFormat=new Intl.DateTimeFormat('en-GB',{timeZone:timezone,hour:'2-digit',hourCycle:'h23'});
const stampFormat=new Intl.DateTimeFormat('pt-BR',{timeZone:timezone,day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const offsetFormat=new Intl.DateTimeFormat('en',{timeZone:timezone,timeZoneName:'longOffset'});
export const dayInBrasilia=stamp=>dateFormat.format(stamp);
export const cadenceStamp=stamp=>stampFormat.format(stamp);
function workingDay(date){return date.getUTCDay()!==0&&date.getUTCDay()!==6;}
function localSlot(date,hour){
 const offset=offsetFormat.formatToParts(date).find(part=>part.type==='timeZoneName').value.slice(3)||'+00:00';
 return Date.parse(date.toISOString().slice(0,10)+'T'+String(hour).padStart(2,'0')+':00:00'+offset);
}

export function businessSlot(anchor,days,hour){
 const cursor=new Date(dayInBrasilia(anchor)+'T12:00:00Z');
 while(days>0){
  cursor.setUTCDate(cursor.getUTCDate()+1);
  if(workingDay(cursor))days--;
 }
 return localSlot(cursor,hour);
}

export function nextEligibleSlot(now,hour){
 const current=new Date(dayInBrasilia(now)+'T12:00:00Z');
 const today=localSlot(current,hour);
 return workingDay(current)&&today>now?today:businessSlot(now,1,hour);
}

export function isBusinessTime(now){
 const hour=Number(hourFormat.format(now));
 return workingDay(new Date(dayInBrasilia(now)+'T12:00:00Z'))&&hour>=9&&hour<18;
}

export function dueForStep(cadence,step,now,spread=false){
 const nominal=businessSlot(cadence.first_at,step===1?cadence.first_days:cadence.second_days,cadence.local_hour);
 return nominal>now?nominal:spread?businessSlot(now,1,cadence.local_hour):nextEligibleSlot(now,cadence.local_hour);
}
