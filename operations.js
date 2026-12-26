import {discClientCard} from './disc.js';
import {recognitionCompanyPanel} from './recognition.js';
import {embeddedActions,embeddedEnabled,videoRoutes} from './video.js';
import {calendarMeetingDate,calendarPanel,instantMeetingLink} from './calendar.js';
import {fathomMeetingPanel,fathomRoutes} from './fathom.js';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {get,all,tx,save,read,list,enqueue} from './db.js';
import {diagnostic,diagnosticStatuses as diagLabels,sheets,checks,today,dayDiff,dateOK,milestone,localDate,metrics,timeGreeting,cycles,modules,cycleModules,officialMilestones} from './method.js';
import {esc,input,area,button,billInfo,companyPage,companyActivity} from './view.js';
import {bills} from './finance.js';
const text=(body,name)=>typeof body[name]==='string'?body[name].trim().slice(0,2000):'';
const fields=(body,count,prefix='f')=>Array.from({length:count},(_,i)=>text(body,prefix+i));
const section=(title,body,beforeTitle='')=>`<section><div class="wrap"><p class="eyebrow">STAR 90 · PROJETO</p>${beforeTitle}<h1>${esc(title)}</h1>${body}</div></section>`;
const href=(root,path,label)=>`<a href="${root}${path}">${esc(label)}</a>`;
const r=(req)=>req.project.id;
const by=(req)=>req.user.email;
const blank=()=>diagnostic.map(group=>group.slice(1).map(()=>''));
const diagnosticOptional=(group,index)=>group===3&&index===6;
const diagnosticStepComplete=(groups,group)=>diagnostic[group].slice(1).every((_,index)=>{
 const value=groups[group]?.[index];
 if(diagnosticOptional(group,index))return true;
 if(group===2&&[2,8].includes(index))return Boolean(value)&&dateOK(value);
 if(group===3&&index===4)return /^\d+$/.test(value??'');
 return Boolean(value);
});
const requiredDiag=groups=>diagnostic.every((_,group)=>diagnosticStepComplete(groups,group));
const dates=['Data de envio','Prazo','Data de revisão','Data da reunião','Data da próxima revisão','Data da revisão conduzida pelo gestor'];
const field=(name,label,value,required=false)=>dates.includes(label)?input(name,label,value,'date',required):area(name,label,value,required);
const showRows=(labels,values)=>`<dl>${labels.map((label,i)=>`<dt><strong>${esc(label)}</strong></dt><dd>${esc(values?.[i]||'—')}</dd>`).join('')}</dl>`;
const priorityLabels=['Prioridade','Indicador','Meta acordada','Responsável','Data de revisão'];
const metricLabels=['Propostas sem próximo passo completo','Tempo em aberto (mediana)','Conversão das propostas decididas'];
const metricFields=['Fonte','Início do período','Data de corte','População analisada','Propostas abertas','Abertas sem próximo passo completo','Datas de envio das abertas (AAAA-MM-DD, uma por linha)','Ganhas','Perdidas','Lacunas de dados'];
function measurement(raw){
 const [source,from,cut,pop,total,missing,sends,won,lost,gaps]=raw;
 if(!source||!pop||!dateOK(from)||!dateOK(cut)||from>cut||![total,missing,won,lost].every(v=>/^\d{1,7}$/.test(v)))return null;
 const sent=sends?sends.split(/\s+/):[];
 if(+missing>+total||sent.length>+total||sent.some(d=>!dateOK(d)||d>cut))return null;
 return {source,from,cut,pop,gaps,data:metrics({total:+total,missing:+missing,won:+won,lost:+lost,ages:sent.map(d=>dayDiff(d,cut))})};
}
const number=v=>v.toLocaleString('pt-BR',{maximumFractionDigits:2});
const metricText=m=>!m||m.value===null?'Sem base para cálculo'+(m?' · '+m.total+' registro(s)':''):number(m.value)+m.unit+' · '+(m.count===undefined?m.total+' proposta(s)':m.count+'/'+m.total);
function compare(base,end){
 return metricLabels.map((label,i)=>{
  const a=base?.data[i],b=end?.data[i];
  return [label,metricText(a),metricText(b),a?.value!=null&&b?.value!=null?number(b.value-a.value)+(i===1?' dias':' p.p.'):'Sem base para cálculo'];
 });
}
function report(project){
 const getData=(kind,key)=>read(project.id,kind,key)?.data;
 const rows=compare(getData('measurement','1')?.result,getData('measurement','90')?.result);
 const detail=[1,90].map(day=>{
  const m=getData('measurement',String(day))?.result;
  return m?`Dia ${day} — Fonte: ${m.source}; período: ${localDate(m.from)} a ${localDate(m.cut)}; população: ${m.pop}; lacunas: ${m.gaps||'sem lacunas informadas'}`:'';
 });
 const closed=[30,60,90].map(day=>`Dia ${day}\n`+sheets[4].slice(1).map((label,i)=>label+': '+(getData('sheet5',String(day))?.values[i]||'—')).join('\n'));
 return ['STAR 90 | Relatório final',project.name,...rows.map(row=>row.join(' | ')),...detail,'Comparabilidade: '+(getData('sheet6')?.values[1]||'—'),'Decisão: '+(getData('sheet6')?.values[0]||'—'),'Proposta inicial: '+(getData('sheet2')?.values.at(-1)||'—'),...closed,'Continuidade',...sheets[6].slice(1).map((label,i)=>label+': '+getData('sheet7')?.values[i])].join('\n\n');
}
function companyData(id){
 const contacts=all('SELECT email FROM users WHERE project=? ORDER BY email',id).map(user=>user.email);
 const activity=get('SELECT max(at) AS latest FROM history WHERE project=?',id)?.latest;
 const portfolio=all('SELECT name,role FROM portfolio_contacts WHERE project=? ORDER BY name COLLATE NOCASE',id);
 return `<dl class="panel company-data" id="contatos"><div><dt>Contatos</dt><dd>${esc(contacts.join(', ')||'Sem usuário cadastrado')}</dd>
  ${portfolio.length?`<dd>${portfolio.map(c=>`${esc(c.name)} · ${esc(c.role)}`).join('<br>')}</dd>`:''}
  <dd><a href="/admin/decisores">Gerenciar sócios e decisores</a></dd></div><div><dt>Última atividade</dt><dd>${companyActivity(activity)}</dd></div></dl>`;
}
const profileFields=[
 ['niche','Nicho'],['location','Cidade e estado'],['plan','Plano'],['revenue','Faturamento inicial'],
 ['people','Pessoas na operação','number'],['since','Cliente desde','date'],['renewal','Próxima renovação','date'],
 ['market','Mercado'],['category','Categoria'],['size','Porte'],['financialHealth','Saúde financeira'],
 ['cnpj','CNPJ'],['legalName','Razão social'],['primaryActivity','Atividade principal'],
 ['fixedSchedule','Agenda fixa'],['nps','NPS médio informado (−100 a 100)']
];
function companyProfile(req,res){
 const profile=read(req.project.id,'companyProfile')?.data||{};
 const form=res.locals.form(req.root+'/perfil',profileFields.map(([key,label,type])=>
  input(key,label,profile[key],type,false)).join('')+button('Salvar perfil'),'company-profile-form');
 const details=[
  ['Nicho',profile.niche],['Programa',profile.plan],
  ['Mercado',profile.market],['Categoria',profile.category],
  ['Localização',profile.location],['Pessoas',profile.people],
  ['Porte',profile.size],['Saúde financeira',profile.financialHealth],
  ['Cliente desde',profile.since?localDate(profile.since):''],['CNPJ',profile.cnpj],
  ['Razão social',profile.legalName],['Atividade principal',profile.primaryActivity],
  ['Agenda fixa',profile.fixedSchedule]
 ];
 const nps=profile.nps?Number(profile.nps):null;
 const overview=`<div class="company-account-summary">
  <section class="panel"><h2>Perfil da conta</h2><p>Dados cadastrais da empresa.</p>
   <dl class="company-account-details">${details.map(([label,value])=>
    `<div><dt>${esc(label)}</dt><dd>${esc(value||'—')}</dd></div>`).join('')}</dl></section>
  <section class="panel"><h2>Indicadores</h2>
   <dl class="company-account-indicators">
    <div><dt>Faturamento inicial</dt><dd>${esc(profile.revenue||'—')}</dd></div>
    <div><dt>NPS médio</dt><dd>${nps===null?'—':nps.toLocaleString('pt-BR')}</dd></div>
   </dl>
   ${nps===null?'<p class="admin-meta">NPS ainda não informado.</p>':`<meter min="-100" max="100" value="${nps}" aria-label="NPS médio informado"></meter>`}
  </section></div>`;
 return {overview,editor:`<section class="panel" id="editar-perfil"><h2>Editar perfil da empresa</h2>${form}</section>`};
}
function companyFollowup(req,res){
 const data=read(req.project.id,'companyFollowup')?.data||{};
 const fields=input('stage','Etapa do atendimento',data.stage,'text',false)
  +input('nextAction','Próxima ação',data.nextAction,'text',false)
  +input('due','Prazo',data.due,'date',false);
 const deliveries='/admin/entregas?'+new URLSearchParams({empresa:req.project.id});
 return `<section class="panel" id="acompanhamento"><h2>Acompanhamento do atendimento</h2>${res.locals.form(req.root+'/acompanhamento',fields+button('Salvar acompanhamento'),'company-profile-form')}<a class="admin-action" href="${esc(deliveries)}">Ver entregas da empresa</a></section>`;
}
function clientAccess(req,res){
 const project=req.project.id;
 const recent=read(project,'clientInvite')?.data;
 const legacy=recent?null:get("SELECT email,hash FROM tokens WHERE project=? AND kind='invite' ORDER BY expires DESC LIMIT 1",project);
 const invite=recent||legacy;
 const active=invite&&get('SELECT email FROM users WHERE email=? AND project=?',invite.email,project);
 const token=invite&&!active&&get("SELECT expires FROM tokens WHERE hash=? AND project=? AND kind='invite'",invite.hash,project);
 const job=token&&!invite.manual&&get(`SELECT status FROM jobs WHERE project=? AND kind='invite'
  AND json_extract(data,'$.hash')=? ORDER BY rowid DESC LIMIT 1`,project,invite.hash);
 const detail=invite?`<p>E-mail do convite · <strong>${esc(invite.email)}</strong></p>
  <p>Status · <strong>${active?'Acesso ativado':!token||token.expires<=Date.now()?'Convite expirado ou substituído':'Aguardando ativação'}</strong>
  ${token&&token.expires>Date.now()&&job?.status==='failed'?' · Falha no envio por e-mail':''}</p>`:
  '<p>Informe o e-mail da pessoa responsável para liberar o acesso.</p>';
 return `<section class="panel" id="acesso-cliente"><h2>Acesso do cliente</h2>${detail}${res.locals.form(req.root+'/convite',
  input('name','Nome do empresário (opcional)','','text',false)+input('email','E-mail do gestor',active?'':invite?.email,'email')+`<div class="client-actions">${button(invite&&!active?'Reenviar convite':'Publicar convite')}
  <button class="admin-secondary" name="delivery" value="link">Gerar link de acesso</button></div>`,'')}</section>`;
}
function videoPanel(req,res,isAdmin){
 const {id}=req.project, root=req.root;
  const meeting=read(id,'videoCall')?.data;
  const meetUrl=meeting?.url;
  const joinMeet=meetUrl?`<a class="button" href="${esc(meetUrl)}" target="_blank" rel="noopener noreferrer">Entrar no Google Meet</a>`:'';
  const manageMeet=isAdmin&&!embeddedEnabled()?`<p><a href="https://meet.google.com/new" target="_blank" rel="noopener noreferrer">Criar reunião no Google Meet</a>. Copie o link da reunião e salve abaixo.</p>`+
   res.locals.form(root+'/videochamada',input('url','Link da reunião do Google Meet',meetUrl,'url')+button('Salvar link'),'')+
   (meetUrl?res.locals.form(root+'/videochamada',`<input type="hidden" name="remove" value="1"><button class="link">Remover link da reunião</button>`,''):''):'';
  const {join,management}=embeddedActions(req,res,meeting,isAdmin);
  if(req.clientPreview)return `<div class="panel"><h3>Videochamada</h3>${calendarMeetingDate(meeting)}<p>${join||joinMeet?'Sala disponível para o cliente.':'Nenhuma reunião disponível.'}</p></div>`;
  const date=calendarMeetingDate(meeting);
  return isAdmin?
   `<div class="panel video-call admin-video" id="videochamada">
    <div class="admin-video-header"><div><h3>Videochamada</h3><span class="video-availability${join||joinMeet?' is-ready':''}">${join?'Sala disponível':joinMeet?'Google Meet disponível':'Nenhuma sala disponível'}</span>${date}</div>${join||joinMeet}</div>
    <div class="admin-video-footer"><div class="admin-video-calendar">${calendarPanel(req,res)}</div>${management}</div>${manageMeet}
   </div>`:
   `<div class="panel video-call" id="videochamada"><h3>Videochamada</h3>${date}${joinMeet}${join}${!meeting?.room&&!meetUrl?'<p>Nenhuma reunião disponível.</p>':''}</div>`;
}
function isUpcomingMeeting(meeting){
 if(!meeting?.start||!meeting.end)return false;
 const now=new Intl.DateTimeFormat('sv-SE',{dateStyle:'short',timeStyle:'medium',timeZone:'America/Sao_Paulo'}).format(new Date()).replace(' ','T');
 return meeting.end>now;
}
function openActions(id){
 return list(id,'sheet4').flatMap(meeting=>meeting.data.actions||[]).filter(a=>!a.done).sort((a,b)=>a.due.localeCompare(b.due));
}
function clientName(req){
 if(req.clientPreview)return '';
 const {id}=req.project;
 const {email}=req.user;
 return read(id,'clientName',email)?.data.name||
  get('SELECT name FROM disc_profiles WHERE project=? AND email=?',id,email)?.name||
  get('SELECT name FROM portfolio_contacts WHERE project=? AND lower(email)=lower(?) ORDER BY id LIMIT 1',id,email)?.name||'';
}
const diagnosisAreas=[
 ['Financeiro','Financeiro'],['Estratégia & Governança','Estratégia'],
 ['Comercial, Marketing & Sucesso do Cliente','Comercial'],
 ['Cultura, Pessoas & Liderança','Cultura'],['Processos & Tecnologia','Processos']
];
function diagnosticOverview(groups,status,scores){
 const rated=scores.filter(Number.isFinite);
 const average=rated.length?Math.round(rated.reduce((sum,value)=>sum+value,0)/rated.length):null;
 const ranked=diagnosisAreas.map(([,label],i)=>({label,score:scores[i]}))
  .filter(item=>Number.isFinite(item.score)).sort((a,b)=>a.score-b.score);
 const requiredFields=diagnostic.flatMap((group,i)=>group.slice(1).map((_,j)=>({i,j}))).filter(({i,j})=>i!==3||j!==6);
 const answered=requiredFields.filter(({i,j})=>groups[i]?.[j]?.trim()).length;
 const progress=Math.round(100*answered/requiredFields.length);
 const point=(index,radius)=>{
  const angle=2*Math.PI*index/diagnosisAreas.length-Math.PI/2;
  return [100+radius*Math.cos(angle),100+radius*Math.sin(angle)].map(n=>n.toFixed(2)).join(',');
 };
 const polygon=radius=>diagnosisAreas.map((_,i)=>point(i,radius)).join(' ');
 const chart=`<svg viewBox="0 0 200 200" aria-hidden="true">${[20,40,60,80].map(radius=>
  `<polygon points="${polygon(radius)}" class="diagnostic-radar-grid"/>`).join('')}
  ${diagnosisAreas.map((_,i)=>`<polyline points="100,100 ${point(i,80)}" class="diagnostic-radar-grid"/>`).join('')}
  ${rated.length===diagnosisAreas.length?`<polygon points="${scores.map((score,i)=>point(i,score*.8)).join(' ')}" class="diagnostic-radar-value"/>`:''}
  ${diagnosisAreas.map((_,i)=>Number.isFinite(scores[i])?`<circle cx="${point(i,scores[i]*.8).split(',')[0]}" cy="${point(i,scores[i]*.8).split(',')[1]}" r="3"/>`:'').join('')}</svg>`;
 const cards=diagnosisAreas.map(([label],i)=>{
  const value=scores[i];
  return `<article class="panel diagnostic-area"><h3>${esc(label)}</h3>
   <strong>${Number.isFinite(value)?value+'%':'—'}</strong>
   ${Number.isFinite(value)?`<meter min="0" max="100" value="${value}" aria-label="${esc(label)}"></meter>`:'<small>Sem nota registrada</small>'}</article>`;
 }).join('');
 return `<div class="diagnostic-dashboard">
  <section class="panel diagnostic-hero"><div class="diagnostic-radar"><h3>Radar empresarial</h3>${chart}
   <ul>${diagnosisAreas.map(([,label],i)=>`<li>${label} <strong>${Number.isFinite(scores[i])?scores[i]+'%':'—'}</strong></li>`).join('')}</ul></div>
   <div class="diagnostic-hero-body"><header class="admin-panel-head"><h2>Diagnóstico comercial</h2>
    <div class="client-actions"><span class="admin-badge">${diagLabels[status]}</span><button type="button" class="admin-secondary" data-print-report>Exportar PDF</button></div></header>
    <div class="diagnostic-overview-metrics"><div class="diagnostic-index"><span>Índice geral</span><strong>${average===null?'—':average+'%'}</strong><small>${rated.length} de 5 áreas avaliadas</small></div>
     <div class="diagnostic-completion"><div class="diagnostic-ring">
      <svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="21"/><circle cx="26" cy="26" r="21" pathLength="100" stroke-dasharray="${progress} 100" transform="rotate(-90 26 26)"/></svg>
      <strong>${progress}%</strong></div><span>${answered} de ${requiredFields.length} campos obrigatórios</span></div></div>
    <div class="diagnostic-highlights">${ranked.length>1?`<p class="diagnostic-low">Menor nota · <strong>${ranked[0].label} (${ranked[0].score}%)</strong></p><p class="diagnostic-high">Maior nota · <strong>${ranked.at(-1).label} (${ranked.at(-1).score}%)</strong></p>`:'<p>As notas são registradas pelo consultor.</p>'}</div></div>
  </section>
  <div class="diagnostic-area-grid">${cards}</div>
 </div>`;
}
function diagnosticDetails(req,res,content,scores){
 const fields=diagnosisAreas.map(([label],i)=>`<label>${esc(label)}<input type="number" name="score${i}" min="0" max="100" step="1" value="${esc(scores[i]??'')}"></label>`).join('');
 const editor=res.locals.form(req.root+'/diagnostico/avaliacao',fields+button('Salvar notas'),'company-profile-form');
 const areas=diagnosisAreas.map(([,label],i)=>{
  const score=scores[i];
  return `<li><span>${esc(label)}</span><strong>${Number.isFinite(score)?score+'%':'—'}</strong></li>`;
 }).join('');
 return `<div class="diagnostic-detail-layout">
  <aside class="panel diagnostic-area-list" aria-label="Notas por área"><h3>Áreas</h3><ul>${areas}</ul>
   <a href="#editar-notas-diagnostico">Editar notas</a></aside>
  <div class="diagnostic-responses">${content}</div>
 </div>
 <details class="panel diagnostic-score-editor" id="editar-notas-diagnostico"><summary>Editar notas das cinco áreas</summary>${editor}</details>`;
}
function diagnosticResponseRows(labels,values){
 const badges=new Map([['sim','yes'],['em parte','partial'],['não','no']]);
 return `<dl class="diagnostic-answer-list">${labels.map((label,i)=>{
  const value=values?.[i]?.trim();
  const badge=badges.get(value?.toLocaleLowerCase('pt-BR'));
  return `<div><dt>${esc(label)}</dt><dd>${badge?`<span class="diagnostic-answer-badge is-${badge}">${esc(value)}</span>`:esc(value||'—')}</dd></div>`;
 }).join('')}</dl>`;
}
export function operations(router,isAdmin){
 videoRoutes(router,isAdmin);
 if(isAdmin){
  fathomRoutes(router);
 }
 router.get('/',(req,res)=>{
  const {id,name,start,customer,ai_limit}=req.project, root=req.root;
  const diag=read(id,'diagnostic')?.data;
  const day=start?1+dayDiff(start,today()):null;
  const milestones=officialMilestones.map(n=>({day:n,approved:Boolean(read(id,'milestone',String(n))?.data.approved)}));
  const open=milestones.find(mark=>!mark.approved)?.day;
  const journey=`<section class="panel"><h2>Jornada STAR 90</h2>
   <p>Dia 1 · ${href(root,'/diagnostico','Diagnóstico e linha de base')}</p>
   <ol class="list">${milestones.map(({day,approved},i)=>`<li>
    <details${day===open?' open':''}><summary>${cycles[i][0]} · Dia ${day} · ${approved?'Validado':'Pendente'}${start?' · '+localDate(milestone(start,day)):''}</summary>
     <p>${cycles[i][1]}</p>
     <ul>${modules.slice(...cycleModules[i]).map(name=>`<li>${name}</li>`).join('')}</ul>
     <p>${href(root,'/marcos/'+day,'Ver critérios do Dia '+day)}</p>
    </details></li>`).join('')}</ol></section>`;
  const outstanding=openActions(id);
  const priority=read(id,'priority')?.data.values;
  const next=outstanding[0]|| (priority&&{action:priority[0],owner:priority[3],due:priority[4]});
  const adjustments=isAdmin?'<section id="configuracao"><h2>Configuração</h2><div class="grid two">'+res.locals.form(root+'/config',input('start','Início oficial',start,'date',false)+input('customer','Identificador do cliente Asaas',customer,'text',false)+input('ai_limit','Limite diário de IA (opcional)',ai_limit,'number',false)+button('Salvar configuração')+`<p><a href="${root}/asaas/cliente">Buscar cliente no Asaas Sandbox</a></p>`)+'</div></section>':'';
  const notifications=all("SELECT data FROM jobs WHERE project=? AND status IN ('done','failed') AND kind IN ('notice','paymentNotice','actionNotice','billNotice','weekNotice','milestoneNotice') ORDER BY rowid DESC LIMIT 8",id);
  const published=read(id,'report');
  const continuity=published?.data.continuity;
  const material=read(id,'material')?.data.released;
  const materialPanel=(material?'<p>'+href(root,'/materiais/apostila','Baixar apostila STAR 90')+'</p>':'')+(isAdmin?res.locals.form(root+'/materiais',button(material?'Recolher apostila':'Liberar apostila'),''):'');
  const summary=`<div class="grid three company-summary"><div class="panel"><h3>Ciclo atual</h3><p>${day==null?'Aguardando início oficial':day<1?'Início programado para '+localDate(start):day<=30?'Organizar a implantação':day<=60?'Ajustar a rotina':day<=90?'Consolidar e transferir':'Calendário de 90 dias concluído'}</p><p>Dias decorridos ${day==null?'—':Math.max(0,day-1)}</p></div><div class="panel"><h3>Próximo passo</h3><p>${next?esc(next.action)+' · '+esc(next.owner)+' · '+localDate(next.due):diag?.status==='submitted'?'Aguardar revisão da consultoria':diag?.status==='validated'?'Registrar a prioridade acordada':'Preencher o diagnóstico'}</p></div><div class="panel"><h3>Próximo marco</h3><p>${open?'Dia '+open+' · '+(start?localDate(milestone(start,open)):'A definir'):'Marcos validados'}</p><p>Entregas aprovadas ${milestones.filter(mark=>mark.approved).length}/${milestones.length}</p></div></div>`;
  const body=`<div class="grid two"><div class="panel"><h3>Diagnóstico e fichas</h3><p>${diagLabels[diag?.status||'draft']}</p>${href(root,'/diagnostico','Abrir diagnóstico')}<ul class="list">${sheets.map((s,i)=>`<li>${href(root,'/fichas/'+(i+1),s[0])}</li>`).join('')}</ul>${href(root,'/financeiro','Financeiro')}${!isAdmin&&!req.clientPreview?' · '+href(root,'/assistente','Assistente STAR 90'):''}</div>
   <div class="panel" id="pendencias"><h3>Marcos e pendências</h3><ul class="list">${[30,60,90].map(n=>`<li>${href(root,'/marcos/'+n,'Dia '+n)} · ${read(id,'milestone',String(n))?.data.approved?'Validado':'Pendente'}</li>`).join('')}</ul>${outstanding.slice(0,6).map(a=>`<p class="${a.due<today()?'overdue':''}">${a.due<today()?'Vencida · ':''}${esc(a.code)} · ${esc(a.action)} · ${localDate(a.due)}</p>`).join('')}${read(id,'report')?href(root,'/relatorio','Consultar relatório final'):''}${continuity?.[1]?`<h3>Compromisso de continuidade</h3><p>${esc(continuity[0])} · ${localDate(continuity[1])} · ${esc(continuity[3])}</p>`:''}<h3>Notificações</h3>${notifications.map(n=>`<p>${esc(JSON.parse(n.data).message)}</p>`).join('')||'<p>Sem notificações.</p>'}</div></div>${materialPanel}${adjustments}`;
  if(isAdmin){
   const meeting=read(id,'videoCall')?.data;
   const upcoming=isUpcomingMeeting(meeting);
   const activity=`<div class="grid two company-summary">
    <section class="panel"><h2>Próxima reunião</h2>${upcoming?calendarMeetingDate(meeting):'<p>Nenhuma reunião agendada.</p>'}
    ${href(root,'/reunioes','Ver reuniões')}</section>
    <section class="panel"><h2>Tarefas pendentes</h2><p>${outstanding.length===1?'1 tarefa em aberto':outstanding.length+' tarefas em aberto'}</p>
    ${href(root,'/pendencias','Ver pendências')}</section>
   </div>`;
   const {overview,editor}=companyProfile(req,res);
   const actions=`<div class="client-actions">${instantMeetingLink(req)}
    <a class="admin-secondary" href="${esc(root)}/visualizar-cliente">Visualizar área do cliente</a>
    <a class="admin-secondary" href="#configuracao">Configuração</a></div>`;
   return res.locals.page(name,companyPage(req,'',overview+companyData(id)+companyFollowup(req,res)+summary+activity+journey+body+clientAccess(req,res)+recognitionCompanyPanel(id)+editor,actions));
  }
  const meeting=read(id,'videoCall')?.data;
  const {join}=embeddedActions(req,res,meeting,false);
  const meetingAction=join|| (meeting?.url?`<a class="button" href="${esc(meeting.url)}" target="_blank" rel="noopener noreferrer">Entrar no Google Meet</a>`:'');
  const openBills=bills(id).filter(b=>['pending','overdue'].includes(b.status));
  const nextText=next?`${esc(next.action)} · ${esc(next.owner)} · ${localDate(next.due)}`:
   diag?.status==='submitted'?'Aguardar revisão da consultoria':diag?.status==='validated'?'Registrar a prioridade acordada':'Preencher o diagnóstico comercial';
  const nextAction=next?`<a class="button" href="#pendencias">Ver pendências</a>`:
   diag?.status==='validated'?`<a class="button" href="${root}/fichas/3">Ver fichas</a>`:
   `<a class="button" href="${root}/diagnostico">${req.clientPreview||diag?.status==='submitted'?'Ver diagnóstico':'Continuar diagnóstico'}</a>`;
  const person=clientName(req);
  const firstName=person.trim().split(/\s+/u)[0];
  const nameForm=req.clientPreview?'':res.locals.form(root+'/nome',
   input('name','Seu nome',person)+button('Salvar nome'),'company-profile-form');
  res.locals.page('Início',`<section class="admin-content"><div class="wrap">
   <div class="client-title admin-heading"><div class="admin-welcome"><h1>${req.clientPreview?'Início':timeGreeting()+(firstName?', '+esc(firstName):'')+'!'} ${req.clientPreview?'':'<span aria-hidden="true">👋</span>'}</h1><p class="admin-meta">${esc(name)}</p></div><a class="button" href="${esc(root)}/dashboard">Dashboard</a></div>
   ${!person&&!req.clientPreview?`<section class="panel"><h2>Como podemos chamar você?</h2>${nameForm}</section>`:''}
   <div class="client-dashboard">
    <section class="panel"><h2>Diagnóstico comercial</h2><p>${diagLabels[diag?.status||'draft']}</p>
     <a class="button" href="${root}/diagnostico">${req.clientPreview||['submitted','validated'].includes(diag?.status)?'Ver diagnóstico':diag?'Continuar questionário':'Responder questionário'}</a></section>
    ${discClientCard(req)}
    <div class="panel"><h2>Próximo passo</h2><p>${nextText}</p>${nextAction}</div>
    <div class="panel"><h2>Próxima reunião</h2>${calendarMeetingDate(meeting)||`<p>${meetingAction?'Sala disponível':'Nenhuma reunião agendada.'}</p>`}
     <div class="client-actions">${href(root,'/reunioes','Ver reuniões')}${req.clientPreview?'':meetingAction}</div></div>
    ${journey}
    <div class="panel"><h2>Financeiro</h2><p>${openBills.length===0?'Nenhuma cobrança em aberto.':openBills.length===1?'1 cobrança em aberto.':openBills.length+' cobranças em aberto.'}</p>
     ${openBills[0]?`<p>${billInfo(openBills[0])}</p>`:''}${href(root,'/financeiro','Ver cobranças')}</div>
   </div>${person&&nameForm?`<details><summary>Editar meu nome</summary>${nameForm}</details>`:''}
   <details><summary>Detalhes do projeto</summary>${summary}${body}</details></div></section>`);
 });
 if(isAdmin){
  router.post('/acompanhamento',(req,res)=>{
   const stage=text(req.body,'stage').slice(0,120);
   const nextAction=text(req.body,'nextAction').slice(0,300);
   const due=text(req.body,'due');
   const back=req.root+'#acompanhamento';
   if(due&&!dateOK(due))return res.locals.go(back,'Informe um prazo válido.');
   save(req.project.id,'companyFollowup','main',{stage,nextAction,due},by(req));
   return res.locals.go(back,'Acompanhamento atualizado.');
  });
  router.post('/perfil',(req,res)=>{
   const profile=Object.fromEntries(profileFields.map(([key])=>[key,text(req.body,key).slice(0,300)]));
   profile.nps=profile.nps.replace(',','.');
   if(profile.nps&&(!/^-?\d{1,3}(?:\.\d{1,2})?$/.test(profile.nps)||Math.abs(Number(profile.nps))>100)){
    return res.locals.go(req.root+'#editar-perfil','Informe um NPS entre −100 e 100.');
   }
   if([profile.since,profile.renewal].some(value=>value&&!dateOK(value))||
    (profile.people&&!/^\d{1,7}$/.test(profile.people))){
    return res.locals.go(req.root+'#editar-perfil','Confira as datas e o número de pessoas.');
   }
   save(req.project.id,'companyProfile','main',profile,by(req));
   return res.locals.go(req.root,'Perfil da empresa atualizado.');
  });
  router.get('/reunioes',(req,res)=>{
   const meeting=read(req.project.id,'videoCall')?.data;
   const upcoming=isUpcomingMeeting(meeting);
   const content=`<h2>Reuniões</h2><div class="panel"><h3>Próxima reunião</h3>${upcoming?calendarMeetingDate(meeting):'<p>Nenhuma reunião agendada.</p>'}</div>`;
   res.locals.page('Reuniões',companyPage(req,'/reunioes',content+videoPanel(req,res,true)+fathomMeetingPanel(req),instantMeetingLink(req)));
  });
  router.get('/pendencias',(req,res)=>{
   const day=today();
   const actions=openActions(req.project.id);
   const content=actions.length?`<ul class="admin-list">${actions.map(a=>`<li><div><strong>${esc(a.action)}</strong><span class="admin-meta">${esc(a.owner)} · ${localDate(a.due)}</span></div>${a.due<day?'<span class="admin-badge is-overdue">Vencida</span>':''}</li>`).join('')}</ul>`:'<p>Nenhuma tarefa pendente.</p>';
   const milestones=[30,60,90].map(n=>`<li>${href(req.root,'/marcos/'+n,'Dia '+n)} · ${read(req.project.id,'milestone',String(n))?.data.approved?'Validado':'Pendente'}</li>`).join('');
   res.locals.page('Pendências',companyPage(req,'/pendencias',`<h2>Pendências</h2><div class="panel"><h3>Tarefas e prazos</h3>${content}</div><div class="panel"><h3>Marcos</h3><ul class="list">${milestones}</ul></div>`));
  });
 }
 if(!isAdmin){
  router.post('/nome',(req,res)=>{
   const name=text(req.body,'name');
   if(!name||name.length>300)return res.locals.go(req.root,'Informe seu nome.');
   save(req.project.id,'clientName',req.user.email,{name},req.user.email);
   return res.locals.go(req.root,'Nome atualizado.');
  });
  router.get('/reunioes',(req,res)=>res.locals.page('Reuniões',section('Reuniões',videoPanel(req,res,false))));
  router.get('/materiais',(req,res)=>{
   const released=read(req.project.id,'material')?.data.released;
   const body=`<h2>Reconhecimento no trabalho</h2><p>Identifique quais gestos de reconhecimento fazem mais diferença para você.</p>
    <a class="button" href="${esc(req.root)}/materiais/reconhecimento">${req.clientPreview?'Ver avaliação':'Iniciar avaliação'}</a>`;
   const workbook=released?`<div class="panel"><h2>Apostila STAR 90</h2><a class="admin-action" href="${req.root}/materiais/apostila">Baixar apostila STAR 90</a></div>`:'';
   res.locals.page('Materiais',section('Materiais',`<div class="panel">${body}</div>${discClientCard(req)}${workbook}`));
  });
 }
 router.post('/videochamada',(req,res)=>{
  if(!isAdmin)return res.sendStatus(403);
  const remove=req.body.remove==='1';
  let url=null;
  if(!remove){
   const value=typeof req.body.url==='string'?req.body.url.trim():'';
   try{
    const parsed=new URL(value);
    if(parsed.origin==='https://meet.google.com'&&!parsed.username&&!parsed.password&&/^\/[a-z]{3}-[a-z]{4}-[a-z]{3}\/?$/.test(parsed.pathname)){
     url=parsed.origin+parsed.pathname.replace(/\/$/,'');
    }
   }catch{}
   if(!url)return res.locals.go(req.root+'/reunioes','Cole o link da reunião do Google Meet no formato https://meet.google.com/abc-defg-hij.');
  }
  tx(()=>{
   if((read(r(req),'videoCall')?.data.url||null)!==url)save(r(req),'videoCall','main',{url},by(req));
  });
  res.locals.go(req.root+'/reunioes',remove?'Link da reunião removido.':'Link da reunião salvo.');
 });
 router.post('/materiais',(req,res)=>{
  if(!isAdmin)return res.sendStatus(403);
  tx(()=>save(r(req),'material','main',{released:!read(r(req),'material')?.data.released},by(req)));
  res.locals.go(req.root+'/reunioes','Acesso à apostila atualizado.');
 });
 router.get('/materiais/apostila',(req,res)=>{
  if(!read(r(req),'material')?.data.released)return res.sendStatus(404);
  res.download(fileURLToPath(new URL('./materials/apostila-star90.pdf',import.meta.url)),'Apostila-STAR-90.pdf');
 });
 router.get('/diagnostico',(req,res)=>{
  const row=read(r(req),'diagnostic');
  const {status='draft',groups=blank(),note} = row?.data||{};
  const root=req.root;
  const editable=!isAdmin&&!req.clientPreview&&['draft','more'].includes(status);
  const completed=diagnostic.map((_,index)=>diagnosticStepComplete(groups,index));
  const nextStep=completed.indexOf(false)+1||5;
  const step=/^[1-5]$/.test(req.query.etapa)?Number(req.query.etapa):editable?nextStep:1;
  const renderGroup=(group,i)=>(isAdmin?diagnosticResponseRows:showRows)(group.slice(1),groups[i]);
  const nav=`<p>${completed.filter(Boolean).length} de 4 etapas completas. Salve a etapa antes de sair para retomar depois.</p>
   <nav class="inline" aria-label="Etapas do diagnóstico">${diagnostic.map(([title],i)=>
    `<a href="?etapa=${i+1}" ${step===i+1?'aria-current="step"':''}>${title}</a>`).join('')}<a href="?etapa=5" ${step===5?'aria-current="step"':''}>Revisão</a></nav>`;
  let body='';
  if(editable&&step<5){
   body=res.locals.form(root+'/diagnostico/'+step,`<input type="hidden" name="version" value="${row?.version||0}"><h2>${diagnostic[step-1][0]}</h2>`+diagnostic[step-1].slice(1).map((label,i)=>field('f'+i,label,groups[step-1][i])).join('')+button('Salvar e continuar'), 'panel');
  }else{
   body=diagnostic.map((group,i)=>`<article class="panel${isAdmin?' diagnostic-response-group':''}"><h3>${group[0]}</h3>${renderGroup(group,i)}</article>`).join('');
   if(editable&&nextStep<5)body+=`<p>Complete as quatro etapas antes de enviar. ${href(root,'/diagnostico?etapa='+nextStep,'Ir para '+diagnostic[nextStep-1][0])}</p>`;
   if(editable&&nextStep===5)body+=res.locals.form(root+'/diagnostico/enviar',`<input type="hidden" name="version" value="${row?.version||0}">`+button('Enviar para revisão'));
  }
  if(isAdmin&&status==='submitted'){
   const [scope,funil,proposal,base]=groups;
   body+=`<div class="panel"><h3>Resumo para revisão</h3><p>Recorte do projeto: ${esc(scope[0])}. Gargalo: ${esc(funil[3])}. Proposta: ${esc(proposal[0])}.</p><p>Lacunas informadas: ${esc(base[6]||'nenhuma informada')}.</p></div>`;
   body+=res.locals.form(root+'/diagnostico/revisar',`<input type="hidden" name="version" value="${row.version}">`+area('note','Complementos ou observação da consultoria','',false)+'<div class="inline"><button class="button" name="decision" value="more">Solicitar complementos</button><button class="button" name="decision" value="validated">Validar diagnóstico</button></div>');
  }
  if(status==='validated'){
   const priority=read(r(req),'priority')?.data.values;
   body+=res.locals.form(root+'/prioridade','<h2>Prioridade acordada</h2>'+priorityLabels.map((label,i)=>field('f'+i,label,priority?.[i],true)).join('')+button('Registrar acordo'));
  }
  body+=href(root,'/historico/diagnostic/main','Histórico de submissões e rascunhos');
  const back=isAdmin?`<a class="admin-back" href="${esc(root)}">← Voltar à ficha da empresa</a>`:'';
  const content=`<p>Situação · <strong>${diagLabels[status]}</strong></p>${note?`<p class="notice">${esc(note)}</p>`:''}${editable?nav:''}${body}`;
  if(!isAdmin)return res.locals.page('Diagnóstico',section('Diagnóstico comercial',content));
  const scores=read(req.project.id,'diagnosticScores')?.data.scores||[];
  res.locals.page('Diagnóstico',companyPage(req,'/diagnostico',
   back+diagnosticOverview(groups,status,scores)+diagnosticDetails(req,res,content,scores)));
 });
 if(isAdmin)router.post('/diagnostico/avaliacao',(req,res)=>{
  const scores=diagnosisAreas.map((_,i)=>text(req.body,'score'+i));
  const url=req.root+'/diagnostico';
  if(scores.some(value=>value&&(!/^\d{1,3}$/.test(value)||Number(value)>100))){
   return res.locals.go(url,'Use notas inteiras de 0 a 100.');
  }
  save(req.project.id,'diagnosticScores','main', {scores:scores.map(value=>value?Number(value):null)},by(req));
  return res.locals.go(url,'Avaliação por área atualizada.');
 });
 router.post('/diagnostico/:action',(req,res)=>{
  const action=req.params.action;
   if(!isAdmin&&action==='avaliacao')return res.sendStatus(403);
  const url=req.root+'/diagnostico';
  const result=tx(()=>{
   const row=read(r(req),'diagnostic');
   const current=row?.data||{status:'draft',groups:blank()};
   if(String(row?.version||0)!==req.body.version)return 'O diagnóstico mudou em outra janela. Revise a versão mais recente.';
   if(isAdmin&&action==='revisar'&&current.status==='submitted'&&['more','validated'].includes(req.body.decision)){
    const status=req.body.decision,note=text(req.body,'note');
    if(status==='more'&&!note)return 'Descreva o complemento solicitado.';
    save(r(req),'diagnostic','main',{...current,status,note},by(req));
    if(status==='validated'){
     const [a,b,c,d]=current.groups;
     save(r(req),'sheet1','main',{values:[a[0],a.slice(1).join(' · '),[b[3],d[5]].join(' · '),d.slice(0,5).join(' · '),b.slice(0,3).join(' · ')]},by(req));
     save(r(req),'sheet2','main',{values:[...c,'']},by(req));
    }
    enqueue('diagnostic:'+r(req)+':'+(row.version+1),r(req),'notice',{message:status==='more'?'A consultoria solicitou complementos.':'A consultoria validou o diagnóstico.'});
    return 'Revisão registrada.';
   }
   if(isAdmin||!['draft','more'].includes(current.status))return null;
   if(action==='enviar'){
    if(!requiredDiag(current.groups))return 'Complete as quatro etapas. Confira datas e informe o volume analisado em números.';
    save(r(req),'diagnostic','main',{...current,status:'submitted'},by(req));
    enqueue('review:'+r(req)+':'+((row?.version||0)+1),r(req),'review',{message:'Diagnóstico disponível para revisão.'});
    return 'Diagnóstico enviado para revisão.';
   }
   if(!/^[1-4]$/.test(action))return null;
   const i=Number(action)-1;
   current.groups[i]=fields(req.body,diagnostic[i].length-1);
   save(r(req),'diagnostic','main',current,by(req));
   return 'Rascunho salvo.';
  });
  if(!result)return res.sendStatus(403);
  const step=/^[1-4]$/.test(action)&&result==='Rascunho salvo.'?'?etapa='+(Number(action)+1):isAdmin?'':'?etapa=5';
  res.locals.go(url+step,result);
 });
 router.post('/prioridade',(req,res)=>{
  if(read(r(req),'diagnostic')?.data.status!=='validated')return res.sendStatus(403);
  const values=fields(req.body,5);
  if(!values.every(Boolean)||!dateOK(values[4]))return res.locals.go(req.root+'/diagnostico','Preencha os dados do acordo.');
  tx(()=>{
   const row=read(r(req),'sheet3')?.data.values||[];
   save(r(req),'priority','main',{values},by(req));
   const diagnosis=read(r(req),'diagnostic').data.groups;
   save(r(req),'sheet3','main',{values:[row[0]||diagnosis[3][5],[values[0],values[1],values[2]].join(' · '),[values[0],values[3],values[4]].join(' · '),row[3]||'',values[4]]},by(req));
  });
  res.locals.go(req.root+'/fichas/3','Prioridade acordada registrada.');
 });
 router.get('/fichas/:number',(req,res)=>{
  const n=Number(req.params.number);
  if(!sheets[n-1])return res.sendStatus(404);
  const root=req.root,id=r(req),kind='sheet'+n;
  const key=n===4?(typeof req.query.registro==='string'?req.query.registro:'new'):n===5?(req.query.marco||'30'):'main';
  if(n===5&&!['30','60','90'].includes(key))return res.sendStatus(404);
  const row=read(id,kind,key);
  if(n===4&&key!=='new'&&!row)return res.sendStatus(404);
  const labels=sheets[n-1].slice(1);
  const values=row?.data.values||[];
  if(n===5&&!row&&req.project.start)values[0]='Dia '+key+' · '+localDate(milestone(req.project.start,Number(key)));
  let body='';
  if(n===4){
   const draft=list(id,'weeklyDraft')[0]?.data;
   if(draft)body+='<div class="panel"><h3>Rascunho da pauta</h3><p>'+esc(draft.message)+'</p>'+draft.actions.map(a=>'<p>'+esc(a.code+' · '+a.action+' · '+a.owner)+' · '+localDate(a.due)+'</p>').join('')+'</div>';
  }
  if(n===4)body+='<p>'+href(root,'/fichas/4','Nova reunião')+'</p>'+list(id,kind).sort((a,b)=>b.data.values[0].localeCompare(a.data.values[0])).map(m=>`<p>${href(root,'/fichas/4?registro='+m.key,localDate(m.data.values[0])+' · '+m.data.values[1])}</p>`).join('');
  if(n===5)body='<nav>'+[30,60,90].map(day=>href(root,'/fichas/5?marco='+day,'Dia '+day)).join(' ')+'</nav>';
  if(n===6){
   const results=[1,30,60,90].map(day=>read(id,'measurement',String(day))?.data.result);
   body+=`<div class="table"><table><thead><tr><th>Indicador</th><th>Dia 1</th><th>Dia 30</th><th>Dia 60</th><th>Dia 90</th><th>Variação 1–90</th></tr></thead><tbody>${compare(results[0],results[3]).map(([label,a,b,delta],i)=>'<tr>'+[label,a,metricText(results[1]?.data[i]),metricText(results[2]?.data[i]),b,delta].map(cell=>'<td>'+esc(cell)+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`;
   if(!req.clientPreview)body+='<p>'+[1,30,60,90].map(day=>href(root,'/medicao/'+day,'Registrar Dia '+day)).join(' · ')+'</p>';
   body+=results.map((m,i)=>m?`<p>Dia ${[1,30,60,90][i]} · ${esc(m.source)} · ${localDate(m.from)} a ${localDate(m.cut)} · ${esc(m.pop)} · Lacunas ${esc(m.gaps||'—')}</p>`:'').join('');
  }
  const locked=(n<=2&&read(id,'diagnostic')?.data.status!=='validated')||(n===3&&!read(id,'priority'));
  const approved=n===5&&read(id,'milestone',key)?.data.approved;
  if(locked)body+='<p>Aguardando a validação do diagnóstico ou o registro da prioridade.</p>';
  else if(approved)body+=showRows(labels,values);
  else{
   let editor=labels.map((label,i)=>field('f'+i,label,values[i],(n===4||n===5)&&!(n===5&&i===4))).join('');
   if(n===4)editor+=Array.from({length:Math.max(6,row?.data.actions?.length||0)},(_,i)=>{
    const a=row?.data.actions[i]||{};
    return `<fieldset><legend>Proposta ${i+1}</legend>${input('code'+i,'Código da proposta',a.code,'text',false)}${input('reason'+i,'Impedimento',a.reason,'text',false)}${input('action'+i,'Próxima ação',a.action,'text',false)}${input('owner'+i,'Responsável',a.owner,'text',false)}${input('due'+i,'Prazo',a.due,'date',false)}<label class="check"><input type="checkbox" name="done${i}" ${a.done?'checked':''}> Ação concluída</label></fieldset>`;
   }).join('');
   body+=res.locals.form(root+'/fichas/'+n,`<input type="hidden" name="key" value="${esc(key)}"><input type="hidden" name="version" value="${row?.version||0}">`+editor+button('Salvar ficha'));
  }
  if(row)body+=href(root,'/historico/'+kind+'/'+key,'Consultar histórico');
  res.locals.page(sheets[n-1][0],section(sheets[n-1][0],body));
 });
 router.post('/fichas/:number',(req,res)=>{
  const n=Number(req.params.number),kind='sheet'+n,key=req.body.key;
  if(!sheets[n-1]||typeof key!=='string'||!(n===4?/^(new|[0-9a-f-]{36})$/.test(key):n===5?/^(30|60|90)$/.test(key):key==='main'))return res.sendStatus(404);
  if((n<=2&&read(r(req),'diagnostic')?.data.status!=='validated')||(n===3&&!read(r(req),'priority'))||(n===5&&read(r(req),'milestone',key)?.data.approved))return res.sendStatus(403);
  const values=fields(req.body,sheets[n-1].length-1),back=req.root+'/fichas/'+n+(n===5?'?marco='+key:n===4&&key!=='new'?'?registro='+key:'');
  if(values.some((v,i)=>dates.includes(sheets[n-1][i+1])&&v&&!dateOK(v)))return res.locals.go(back,'Confira as datas.');
  const data={values};
  if(n===4){
   data.actions=Array.from({length:6},(_,i)=>Object.fromEntries([...['code','reason','action','owner','due'].map(k=>[k,text(req.body,k+i)]),['done',req.body['done'+i]==='on']])).filter(a=>a.code||a.action||a.owner||a.due||a.reason);
   if(!values.every(Boolean)||!data.actions.length||data.actions.some(a=>!a.code||!a.action||!a.owner||!dateOK(a.due)))return res.locals.go(back,'Registre a reunião e preencha código, ação, responsável e prazo de cada proposta.');
  }
  if(n===5&&!values.slice(0,4).every(Boolean))return res.locals.go(back,'Preencha marco, evidência, decisão e responsável com prazo.');
  const actual=key==='new'?randomUUID():key;
  const saved=tx(()=>{
   const row=read(r(req),kind,key);
   if(String(row?.version||0)!==req.body.version||(n===4&&key!=='new'&&!row))return false;
   save(r(req),kind,actual,data,by(req));
   return true;
  });
  res.locals.go(n===4&&saved?req.root+'/fichas/4?registro='+actual:back,saved?'Ficha salva.':'A ficha foi atualizada em outra janela. Revise a versão mais recente.');
 });
 router.get('/medicao/:day',(req,res)=>{
  if(!['1','30','60','90'].includes(req.params.day))return res.sendStatus(404);
  const raw=read(r(req),'measurement',req.params.day)?.data.raw;
  const body=metricFields.map((label,i)=>i===6||i===9?area('f'+i,label,raw?.[i],false):input('f'+i,label,raw?.[i],[1,2].includes(i)?'date':[4,5,7,8].includes(i)?'number':'text')).join('');
  res.locals.page('Registrar indicadores',section('Indicadores · Dia '+req.params.day,res.locals.form(req.root+'/medicao/'+req.params.day,body+button('Salvar medição'))));
 });
 router.post('/medicao/:day',(req,res)=>{
  const day=req.params.day;
  if(!['1','30','60','90'].includes(day))return res.sendStatus(404);
  const raw=fields(req.body,metricFields.length),result=measurement(raw);
  if(!result)return res.locals.go(req.root+'/medicao/'+day,'Confira datas, população e contagens. Use uma data de envio por linha, até a data de corte.');
  tx(()=>save(r(req),'measurement',day,{raw,result},by(req)));
  res.locals.go(req.root+'/fichas/6','Indicadores salvos.');
 });
 router.get('/marcos/:day',(req,res)=>{
  const day=Number(req.params.day),idx=[30,60,90].indexOf(day);
  if(idx<0)return res.sendStatus(404);
  const current=read(r(req),'milestone',String(day))?.data;
  const ref=[[1,3,4],[4,6,5],[6,7,5]][idx];
  const values=checks[idx].map((label,i)=>`<label class="check"><input name="c${i}" type="checkbox" ${current?.checks[i]?'checked':''}> ${label}</label><p>${href(req.root,'/fichas/'+ref[i]+(ref[i]===5?'?marco='+day:''),'Abrir ficha '+ref[i])}</p>`).join('');
  const closed=read(r(req),'sheet5',String(day))?.data.values;
  const draft=read(r(req),'milestoneDraft',String(day))?.data;
  res.locals.page('Dia '+day,section('Dia '+day,`<p>${req.project.start?localDate(milestone(req.project.start,day)):'Data a definir'} · ${current?.approved?'Validado':'Em preparação'}</p>
   ${current?.approved?'<ul>'+checks[idx].map(label=>'<li>'+esc(label)+'</li>').join('')+'</ul>':res.locals.form(req.root+'/marcos/'+day,values+'<div class="inline"><button class="button" name="decision" value="save">Salvar checklist</button>'+(isAdmin?'<button class="button" name="decision" value="approve">Validar marco</button>':'')+'</div>')}
   <h2>Decisão da diretoria</h2>${closed?showRows(sheets[4].slice(1),closed):'<p>A decisão ainda não foi registrada.</p>'}${href(req.root,'/fichas/5?marco='+day,'Abrir ficha de decisão')}
   ${isAdmin&&draft?`<div class="panel"><h3>Rascunho de devolutiva</h3><p>${esc(draft.message)}</p></div>`:''}
   ${day===90&&isAdmin&&current?.approved&&!read(r(req),'report')?res.locals.form(req.root+'/relatorio',button('Publicar relatório final')):''}${day===90&&read(r(req),'report')?href(req.root,'/relatorio','Consultar relatório publicado'):''}`));
 });
 router.post('/marcos/:day',(req,res)=>{
  const day=Number(req.params.day);
  if(![30,60,90].includes(day))return res.sendStatus(404);
  const approved=req.body.decision==='approve',checked=[0,1,2].map(i=>req.body['c'+i]==='on'),id=r(req);
  if(approved&&!isAdmin)return res.sendStatus(403);
  if(read(id,'milestone',String(day))?.data.approved)return res.sendStatus(409);
  const decision=read(id,'sheet5',String(day));
  const continuity=read(id,'sheet7')?.data.values;
  const prior=day===30||read(id,'milestone',String(day-30))?.data.approved;
  const ready=day===30?read(id,'diagnostic')?.data.status==='validated'&&read(id,'priority')&&list(id,'sheet4').length:
   day===60?read(id,'measurement','60')&&list(id,'sheet4').length:
   read(id,'measurement','1')&&read(id,'measurement','90')&&read(id,'sheet6')?.data.values[0]&&read(id,'sheet2')?.data.values.at(-1)&&continuity?.[0]&&dateOK(continuity[1])&&continuity[2]&&continuity[3]&&dateOK(continuity[6])&&continuity[7];
  if(approved&&(!req.project.start||!checked.every(Boolean)||!decision||!prior||!ready))return res.locals.go(req.root+'/marcos/'+day,'Registre o início, as entregas, a decisão e os marcos anteriores antes de validar.');
  tx(()=>save(id,'milestone',String(day),{approved,checks:checked,...(approved&&day===90?{report:report(req.project),continuity}: {})},by(req)));
  res.locals.go(req.root+'/marcos/'+day,approved?'Marco validado.':'Checklist salvo.');
 });
 router.get('/historico/:kind/:key',(req,res)=>{
  const {kind,key}=req.params;
  if(!/^(diagnostic|sheet[1-7]|measurement|milestone|priority)$/.test(kind))return res.sendStatus(404);
  const history=all('SELECT data,at FROM history WHERE project=? AND kind=? AND key=? ORDER BY id DESC',r(req),kind,key);
  if(!history.length)return res.sendStatus(404);
  res.locals.page('Histórico',section('Histórico',history.map(h=>`<details><summary>${esc(new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'medium',timeZone:'America/Sao_Paulo'}).format(new Date(h.at.replace(' ','T')+'Z')))}</summary><pre>${esc(JSON.stringify(JSON.parse(h.data),null,2))}</pre></details>`).join('')));
 });
 router.post('/relatorio',(req,res)=>{
  if(!isAdmin)return res.sendStatus(403);
  if(!read(r(req),'milestone','90')?.data.approved)return res.sendStatus(409);
  tx(()=>{
   if(read(r(req),'report'))return;
   save(r(req),'report','main',{text:read(r(req),'milestone','90').data.report||report(req.project),continuity:read(r(req),'milestone','90').data.continuity},by(req));
   enqueue('final:'+r(req),r(req),'notice',{message:'Relatório final disponível e compromisso de continuidade registrado.'});
  });
  res.locals.go(req.root+'/relatorio','Relatório publicado.');
 });
 router.get('/relatorio',(req,res)=>{
  const row=read(r(req),'report');
  if(!row)return res.sendStatus(404);
  res.locals.page('Relatório final',section('Relatório final',`<a class="button" href="${req.root}/relatorio/baixar">Baixar relatório</a><pre>${esc(row.data.text)}</pre>`));
 });
 router.get('/relatorio/baixar',(req,res)=>{
  const row=read(r(req),'report');
  if(!row)return res.sendStatus(404);
  res.attachment('relatorio-star90.txt').type('text/plain').send(row.data.text);
 });
}
