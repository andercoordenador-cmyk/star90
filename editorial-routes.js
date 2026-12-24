import {planView,decidePlan} from './star-plan-view.js';
import {all} from './db.js';
import {esc,button} from './view.js';
import {brand,latest} from './marketing.js';
import {accountFor,publishScope} from './ig-account.js';
import {formats,enabled} from './ig-posts.js';
import {operator,switchPaused,globalPause,policy,modes,zoneOf,localTime,schedulerEnabled,day} from './editorial-policy.js';
import {pauseAll,nextSlot,setPolicy,pause,schedule,decideSchedule} from './editorial.js';

export const calendarPath='/admin/agentes/marketing/calendario';
const url=([workspace,company],path=calendarPath)=>path+'?'+new URLSearchParams({workspace,company});
const hidden=(k,v)=>`<input type="hidden" name="${k}" value="${esc(v)}">`;
const states={manual:'Lembrete manual',pending:'Aguardando aprovação',queued:'Agendada',working:'Em processamento',missed:'Horário expirado',
 cancelled:'Cancelada',published:'Publicada',uncertain:'Sem confirmação · não repetir',failed:'Falha',done:'Concluída pelo gestor'};
export const calendarLink=scope=>`<a class="admin-action" href="${esc(url(scope))}">Calendário editorial</a>`;
function page(scope,form,selected){
 const [w,c]=scope,p=policy(scope),a=accountFor(scope),zone=zoneOf(scope);
 const manual=p.mode==='manual';
 const submit=(operation,body,id='')=>form(url(scope),hidden('operation',operation)+hidden('id',id)+body,'mk-form');
 const pieces=all(`SELECT s.id,json_extract(s.data,'$.attention') AS title FROM studio_pieces s
  WHERE s.workspace_id=? AND s.company_id=? AND s.version=? AND s.status='approved'
  AND NOT EXISTS(SELECT 1 FROM studio_pieces n WHERE n.workspace_id=s.workspace_id AND n.company_id=s.company_id AND n.parent=s.id)
  ORDER BY s.created DESC LIMIT 100`,w,c,latest(scope)?.version??0);
 const rows=all(`SELECT j.*,json_extract(s.data,'$.attention') AS title FROM editorial_jobs j
  JOIN studio_pieces s ON s.workspace_id=j.workspace_id AND s.company_id=j.company_id AND s.id=j.piece
  WHERE j.workspace_id=? AND j.company_id=? ORDER BY j.due`,w,c);
 const active=rows.filter(r=>['manual','pending','queued','working'].includes(r.state));
 const history=rows.filter(r=>!['manual','pending','queued','working'].includes(r.state)).reverse().slice(0,30);
 const setting=`<label>Modo de operação<select name="mode">${Object.entries(modes).map(([value,name])=>`<option value="${value}" ${p.mode===value?'selected':''}>${name}</option>`).join('')}</select></label>
 <label>Publicações em 24 h<input type="number" name="daily" value="${p.daily}" min="1" max="10" required></label>
 <label>Intervalo mínimo em minutos<input type="number" name="gap" value="${p.gap}" min="15" max="1440" required></label>
 <label>Horário preferido<input name="preferred" type="time" required value="${p.preferred}"></label>
 <p>Manual cria lembretes. Semiautomático exige aprovação do horário. Automático publica as peças selecionadas e aprovadas no estúdio. Conteúdo sensível sempre exige aprovação do horário.</p>
 <p>Trocar de modo cancela agendamentos automáticos e pendências. Lembretes manuais são preservados.</p>
 <label><input type="checkbox" name="renew" value="yes" ${p.renew?'checked':''}> Renovar o token do Instagram na última semana de validade nos modos com envio.</label>
 <label><input type="checkbox" name="drafts" value="yes" ${p.draft_version===latest(scope)?.version&&p.draft_version?'checked':''}> Produzir até um rascunho AIDA diário com o primeiro sinal do radar, no briefing atual. Autorizo enviar o tema, briefing, memória e histórico à Groq. Consome cota de IA e aguarda revisão humana.</label>
 <label><input type="checkbox" name="consent" value="yes"> Autorizo o processamento sem sessão nos modos com envio.</label>
 ${button('Salvar controles')}`;
 const connected=a&&a.expires>Date.now()&&a.scopes.split(',').includes(publishScope);
 const compose=`${hidden('mode',p.mode)}${hidden('revision',a?.revision)}${hidden('username',a?.username)}
 <label>Peça aprovada<select name="piece" required><option value="">Escolha uma peça</option>${pieces.map(r=>`<option value="${r.id}" ${r.id===selected?'selected':''}>${esc(r.title)} · ${r.id.slice(0,8)}</option>`).join('')}</select></label>
 <div class="mk-grid"><label>Formato<select name="format">${Object.entries(formats).filter(([k])=>manual||a?.kind==='BUSINESS'||!k.startsWith('story')).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label>
 <label>Data e hora · ${esc(zone)}<input type="datetime-local" name="when" required value="${esc(nextSlot(scope))}"></label>
 <label>Conteúdo sensível<select name="sensitive" required><option value="yes">Sim ou em dúvida</option><option value="no">Não</option></select></label>
 <label>Declarar uso de IA<select name="ai" required><option value="">Selecione</option><option value="yes">Sim</option><option value="no">Não</option></select></label></div>
 <p>Sugestão baseada no horário preferido e nos limites da agenda. Escolha um horário entre 10 minutos e 90 dias a partir de agora.</p>
 ${manual?'':`<label><input type="checkbox" name="confirm" value="yes" required> Autorizo preparar e publicar esta peça em @${esc(a?.username)} no horário indicado, com tolerância de até 10 minutos após o horário e respeitando as aprovações.</label>`}
 ${button(manual?'Criar lembrete':'Adicionar à agenda')}`;
 function entry(j){
  const stamp=localTime(j.due,j.zone);
  return `<article id="slot-${j.id}"><small>${stamp.slice(8,10)}/${stamp.slice(5,7)}/${stamp.slice(0,4)} · ${stamp.slice(11)} · ${esc(j.zone)}</small>
   <h3>${esc(j.title)}</h3><strong>${states[j.state]}</strong>
   <p>${formats[j.format]} · ${modes[j.mode]} ${j.username?'· @'+esc(j.username):''} · IA ${j.ai?'declarada':'não declarada'}${j.sensitive?' · Sensível':''}</p>
   <a href="${esc(url(scope,'/admin/agentes/marketing/estudio')+'&id='+j.piece)}">Conferir peça</a>
   ${j.reviewer?`<p>Autorização · ${esc(j.reviewer)}</p>`:''}
   ${j.note?`<p>${esc(j.note)}</p>`:''}
   ${j.state==='pending'?submit('approve',`<label><input type="checkbox" name="confirm" required value="yes"> Conferi a peça, a conta, o horário e os riscos.</label>${button('Aprovar publicação agendada')}`,j.id):''}
   ${j.state==='manual'?submit('done',button('Marcar como concluída'),j.id):''}
   ${['pending','queued','working','manual'].includes(j.state)?submit('cancel',button('Cancelar este horário'),j.id):''}</article>`;
 }
 const today=Date.parse(localTime(Date.now(),zone).slice(0,10)+'T00:00Z');
 const week=Array.from({length:7},(_,i)=>{
  const d=new Date(today+i*day).toISOString().slice(0,10);
  const items=active.filter(r=>localTime(r.due,zone).startsWith(d));
  const label=`${d.slice(8)}/${d.slice(5,7)} · ${items.length}`;
  return items.length?`<a href="#slot-${items[0].id}">${label}</a>`:`<span>${label}</span>`;
 }).join('');
 return `<section class="admin-content"><div class="wrap agency-center mk">
 <nav><a href="${esc(url(scope,'/admin/agentes/marketing'))}">← Agência de Marketing IA</a><a href="${esc(url(scope,'/admin/agentes/marketing/instagram'))}">Instagram e histórico de envios</a></nav>
 <h1>Calendário editorial</h1><p>${esc(brand(scope).name)} · ${modes[p.mode]} · ${esc(zone)}</p>
 ${planView(scope,submit)}
 ${globalPause()?'<p role="alert">Pausa geral no servidor. Nenhuma automação de marketing será iniciada.</p>':''}
 ${operator(scope[2])?submit(switchPaused()?'resumeAll':'pauseAll',button(switchPaused()?'Retomar todas as empresas':'Suspender automações de todas as empresas')):''}
 ${submit(p.paused?'resume':'pause',p.paused?'<p>Agendamentos pausados. Retomar pode executar horários ainda dentro da tolerância.</p>'+button('Retomar automações desta empresa'):button('Suspender automações desta empresa'))}
 ${!manual&&(!enabled()||!schedulerEnabled())?'<p role="alert">Envio agendado desligado no servidor. A fila não será enviada enquanto estiver desligado.</p>':''}
 <details><summary>Autonomia e frequência · ${p.daily} em 24 h · mínimo de ${p.gap} min</summary>${submit('policy',setting)}</details>
 <details ${selected?'open':''}><summary>Adicionar à agenda</summary>${!pieces.length?'<p>Aprove uma versão no Estúdio Criativo.</p>':!manual&&!connected?'<p>Conecte o Instagram com permissão de publicação.</p>':submit('schedule',compose)}</details>
 <h2>Próximos sete dias</h2><nav class="editorial-week">${week}</nav>
 <h2>Agenda · ${active.length}</h2><div class="mk-grid">${active.map(entry).join('')||'<p>Nenhuma peça agendada.</p>'}</div>
 <details><summary>Histórico · últimas 30 entradas</summary>${history.map(entry).join('')}</details></div></section>`;
}
export function editorialRoutes(app){
 app.get(calendarPath,(req,res)=>res.locals.page('Calendário editorial',page(res.locals.marketing.scope,res.locals.form,req.query.piece),{agencyStyles:true}));
 app.post(calendarPath,(req,res)=>{
  const {scope}=res.locals.marketing,b=req.body;
  try{
   if(['plan-approve','plan-reset'].includes(b.operation)){
    if(!decidePlan(scope,b))return res.sendStatus(422);
    return res.locals.go(url(scope)+'#plano','Revisão interna atualizada. Nenhuma publicação agendada.');
   }
   if(b.operation==='policy')setPolicy(scope,b);
   else if(b.operation==='pauseAll'||b.operation==='resumeAll')pauseAll(scope,b.operation==='pauseAll');
   else if(b.operation==='pause'||b.operation==='resume')pause(scope,b.operation==='pause');
   else if(b.operation==='schedule')schedule(scope,b);
   else if(b.operation==='approve'&&b.confirm!=='yes')return res.sendStatus(422);
   else decideSchedule(scope,b.id,b.operation);
   res.locals.go(url(scope),'Calendário atualizado.');
  }catch{res.locals.go(url(scope),'Alteração não aplicada. Confira as autorizações, a peça, o modo, o horário e os limites.');}
 });
}
