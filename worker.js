import nodemailer from 'nodemailer';
import {processIntakeAi} from './intake-ai.js';
import {syncITFlowSupport} from './itflow-support.js';
import {drainOutboundCadence} from './outbound-cadence.js';
import {all,get,run,read,list,save,enqueue,tx} from './db.js';
import {today,milestone,dayDiff,localDate} from './method.js';
const smtp=process.env.SMTP_URL&&nodemailer.createTransport(process.env.SMTP_URL,{connectionTimeout:10000,socketTimeout:15000});
const brevo=process.env.BREVO_API_KEY;
async function sendMail(to,subject,message){
 if(brevo){
  const result=await fetch('https://api.brevo.com/v3/smtp/email',{
   method:'POST',headers:{'api-key':brevo,'Content-Type':'application/json'},
   body:JSON.stringify({sender:{email:process.env.MAIL_FROM},to:[{email:to}],subject,textContent:message}),
   signal:AbortSignal.timeout(15000)
  });
  if(!result.ok)throw Error('Falha no envio transacional');
  return;
 }
 await smtp.sendMail({from:process.env.MAIL_FROM,to,subject,text:message});
}
const projectEmails=p=>all('SELECT email FROM users WHERE project=?',p).map(u=>u.email);
const adminEmails=()=>all('SELECT email FROM users WHERE project IS NULL').map(u=>u.email);
const server=process.env.APP_URL||process.env.RENDER_EXTERNAL_URL||'http://localhost:3000';
const offsets=(process.env.BILL_REMINDER_DAYS||'3,0').split(',').map(Number).filter(n=>Number.isInteger(n)&&n>=0);
const billOpen=b=>b&&['pending','overdue'].includes(b.status);
function schedule(){
 const date=today();
 for(const p of all('SELECT * FROM projects WHERE paused=0')){
  const meetings=list(p.id,'sheet4');
  const outstanding=meetings.flatMap(m=>(m.data.actions||[]).map((a,i)=>({...a,key:m.key,index:i}))).filter(a=>!a.done);
  for(const a of outstanding){
   if(dayDiff(date,a.due)<=2)enqueue('action:'+p.id+':'+a.key+':'+a.index+':'+a.due,p.id,'actionNotice',{meeting:a.key,index:a.index,due:a.due,message:`Revise a ação da proposta ${a.code}, com prazo em ${localDate(a.due)}.`});
  }
  if(p.start&&p.start<=date){
   const days=dayDiff(p.start,date);
   if(days<90){
    const week=Math.floor(days/7),key=String(week+1);
    tx(()=>{
     if(read(p.id,'weeklyDraft',key))return;
     save(p.id,'weeklyDraft',key,{message:'Revise o indicador, as ações vencidas e os impedimentos que precisam de decisão.',actions:outstanding},'agendador');
     enqueue('week:'+p.id+':'+key,p.id,'weekNotice',{key,message:'A pauta semanal está disponível na ficha de revisão.'});
    });
   }
   for(const day of [30,60,90]){
    const key=String(day);
    if(date<milestone(p.start,day)||read(p.id,'milestone',key)?.data.approved)continue;
    tx(()=>{
     if(read(p.id,'milestoneDraft',key))return;
     const decision=read(p.id,'sheet5',key)?.data.values;
     const summary=decision?.[2]?'Decisão em registro: '+decision[2]:'A decisão do marco ainda precisa ser registrada.';
     save(p.id,'milestoneDraft',key,{message:`Dia ${day}. ${meetings.length} revisão(ões) registrada(s). ${summary}`},'agendador');
     enqueue('milestone:'+p.id+':'+key,p.id,'milestoneNotice',{key,message:`A devolutiva do Dia ${day} está em rascunho.`});
    });
   }
  }
  for(const b of all("SELECT * FROM bills WHERE project=? AND status IN ('pending','overdue')",p.id)){
   const data=JSON.parse(b.data),distance=dayDiff(date,data.due);
   if(offsets.includes(distance))enqueue('due:'+b.id+':'+data.due+':'+distance,p.id,'billNotice',{id:b.id,message:`A cobrança de ${data.service} vence em ${localDate(data.due)}.`});
  }
 }
}
function applicable(job,data){
 if(['invite','reset'].includes(job.kind))return get('SELECT hash FROM tokens WHERE hash=? AND expires>?',data.hash,Date.now());
 if(job.kind==='milestoneNotice') return !read(job.project,'milestone',data.key)?.data.approved;
 if(job.kind==='review') return read(job.project,'diagnostic')?.data.status==='submitted';
 if(job.kind==='billNotice'||job.kind==='paymentNotice'){
  const bill=get('SELECT status FROM bills WHERE project=? AND id=?',job.project,data.id);
  return job.kind==='paymentNotice'?bill?.status==='paid':billOpen(bill);
 }
 if(job.kind==='actionNotice'){
  const action=read(job.project,'sheet4',data.meeting)?.data.actions?.[data.index];
  return action&&!action.done&&action.due===data.due;
 }
 return true;
}
let working=false;
export async function tick(){
 if(working)return;
 working=true;
 try{
  schedule();
  const jobs=all("SELECT * FROM jobs WHERE status='pending' AND kind!='lead' AND next<=? AND (project IS NULL OR kind IN ('invite','reset') OR project IN (SELECT id FROM projects WHERE paused=0)) ORDER BY rowid LIMIT 20",Date.now());
  for(const job of jobs){
   const now=Date.now();
   if(!run("UPDATE jobs SET next=?,tries=tries+1 WHERE id=? AND status='pending' AND next<=?",now+120000,job.id,now).changes)continue;
   const data=JSON.parse(job.data);
   const access=['invite','reset'].includes(job.kind);
   try{
    if(job.kind==='leadAi'){
     await processIntakeAi(job,data.id);
     continue;
    }
    if(!applicable(job,data)){run("UPDATE jobs SET status='skipped',data=? WHERE id=?",JSON.stringify({message:data.message||'Acesso expirado'}),job.id);continue;}
    if(smtp||brevo){
     const recipients=access?[data.email]:['review','milestoneNotice'].includes(job.kind)?adminEmails():projectEmails(job.project);
     const message=access?(job.kind==='invite'?'Seu convite STAR 90 está disponível por 72 horas.':'Seu link de recuperação está disponível por uma hora.')+'\n'+data.url:data.message+'\n'+server;
     for(const to of recipients){
      if(get('SELECT job FROM deliveries WHERE job=? AND recipient=?',job.id,to))continue;
      await sendMail(to,access?'Acesso ao STAR 90':'Atualização do STAR 90',message);
      run('INSERT OR IGNORE INTO deliveries VALUES(?,?)',job.id,to);
     }
    }else if(access)throw Error('SMTP indisponível');
    run("UPDATE jobs SET status='done',data=? WHERE id=?",JSON.stringify({message:data.message||'Instruções enviadas'}),job.id);
   }catch{
    run('UPDATE jobs SET status=?,next=? WHERE id=? AND status=? AND tries=?',job.tries>=2?'failed':'pending',now+2**job.tries*60000,job.id,'pending',job.tries+1);
   }
  }
  run('DELETE FROM sessions WHERE expires<?',Date.now());
  run('DELETE FROM tokens WHERE expires<?',Date.now());
  run("UPDATE jobs SET data='{}' WHERE kind IN ('invite','reset') AND status='failed' AND next<?",Date.now()-72*3600000);
  await syncITFlowSupport();
  await drainOutboundCadence();
 }finally{working=false;}
}
export function startWorker(){
 const work=()=>tick().catch(()=>console.error('Falha no agendador STAR 90'));
 work();
 setInterval(work,60000).unref();
}
