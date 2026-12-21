import {z} from 'zod';
import {normalizeSdr} from './crm-sdr-ai.js';

export const triggers={lead:'Novo lead',message:'Mensagem recebida',qualified:'MQL',stage:'Mudança de etapa',silent:'Sem resposta',opening:'Abertura após entrada fora de horário',overdue:'Tarefa vencida',proposal:'Proposta enviada',won:'Venda ganha',lost:'Venda perdida'};
const channel=z.enum(['','whatsapp','openwa','instagram']);
export const methodology=z.object({
 mqlOnWin:z.boolean().default(false),
 thirdDays:z.number().int().min(1).max(90).nullable().default(null),
 agents:z.array(z.object({name:z.string().trim().min(1).max(60),channel,focus:z.string().trim().min(1).max(500),greeting:z.string().trim().max(200).regex(/^[^?]*$/)})).max(4)
  .refine(rows=>new Set(rows.map(r=>r.channel)).size===rows.length).default([]),
 video:z.string().trim().regex(/^([0-9]{5,40})?$/).default(''),
 rules:z.array(z.object({event:z.enum(Object.keys(triggers)),channel,stage:z.string().max(80),
  minutes:z.number().int().min(0).max(43200),action:z.enum(['alert','task']),title:z.string().trim().min(1).max(180)})).max(20).default([]),
 distribution:z.enum(["fixed","balanced"]).default("fixed"),enabled:z.boolean(),holidays:z.array(z.iso.date()).max(100),
 thirdMinutes:z.number().int().min(1).max(2400).nullable(),
 secondMinutes:z.number().int().min(1).max(2400),
 greeting:z.string().trim().min(1).max(200).regex(/^[^?]+$/),
 segment:z.string().max(120),icp:z.string().max(500)
});

export function thirdDue(settings,tz,stamp){
 const {thirdDays,thirdMinutes}=settings.inside;
 if(thirdDays)return businessDue(settings,tz,stamp+thirdDays*86400000);
 return thirdMinutes?businessDue(settings,tz,stamp,thirdMinutes):null;
}

export function evaluate(settings,saved){
 const missing=settings.questions.filter(q=>q.required&&!Object.hasOwn(saved,q.id));
 const criteria=settings.questions.filter(q=>q.allowed.length);
 const mismatch=criteria.some(q=>Object.hasOwn(saved,q.id)&&!q.allowed.some(v=>normalizeSdr(v)===normalizeSdr(saved[q.id])));
 const ready=!settings.inside?.enabled||criteria.length>0&&criteria.every(q=>Object.hasOwn(saved,q.id));
 const onWin=settings.inside?.enabled&&settings.inside.mqlOnWin;
 const complete=!missing.length&&!mismatch;
 return {missing,mismatch,qualified:!onWin&&!!ready&&complete,prequalified:!!onWin&&complete};
}

const formatters=new Map();
function local(timezone,stamp){
 if(!formatters.has(timezone))formatters.set(timezone,new Intl.DateTimeFormat('sv-SE',{
  timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
 }));
 return formatters.get(timezone).format(stamp);
}
export function open(s,tz,stamp){
 if(s.always&&!s.inside?.enabled)return true;
 const [date,time]=local(tz,stamp).split(' ');
 return !s.inside?.holidays.includes(date)&&s.days.includes(new Date(date).getUTCDay())&&time>=s.start&&time<s.end;
}
export function businessDue(s,tz,stamp,minutes=0){
 // Count elapsed working minutes in UTC, interpreting each slot in the team's zone.
 let time=Math.floor(stamp/60000)*60000;
 const stop=time+900*86400000;
 for(;time<stop;time+=60000){
  if(open(s,tz,time)){
   if(!minutes)return Math.max(stamp,time);
   minutes--;
  }else{
   // Skip closed hours without crossing a possible opening.
   const [,clock]=local(tz,time).split(' ');
   if(clock.slice(0,2)!==s.start.slice(0,2))time+=(59-Number(clock.slice(3)))*60000;
  }
 }
 return null;
}
