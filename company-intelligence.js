import {randomUUID} from 'node:crypto';
import rateLimit from 'express-rate-limit';
import {all,get,read,run} from './db.js';
import {same} from './auth.js';
import {localDate,diagnosticStatuses} from './method.js';
import {area,button,esc,input} from './view.js';
import {crmEnabled} from './crm-enabled.js';
import {defaultWorkspace} from './crm-lead-data.js';
import {
 actionsFor, actionStatuses, assess, assessments, classifications, clean, companies, company,
 generatePlan, libraryKinds, normalized, phases, pillars, priorities, profileFields,
 saveMetric, saveProfile, saveSource, source, sourceKinds, sources, today, updateAction
} from './company-intelligence-model.js';
import {answerQuestion, evidenceLabel, extractUpload, parseUpload, sendPdf} from './company-intelligence-io.js';

const root='/admin/empresas/inteligencia';
const url=id=>root+'/'+encodeURIComponent(id);
const absent='Não informado';
const show=value=>esc(value||absent);
const link=(href,label)=>`<a class="admin-action" href="${esc(href)}">${esc(label)}</a>`;
const page=(res,title,body)=>res.locals.page(title,`<section class="admin-content"><div class="wrap">
 <div class="admin-heading"><h1>${esc(title)}</h1></div>${body}</div></section>`);
const panel=(title,content)=>`<section class="panel"><h2>${esc(title)}</h2>${content}</section>`;
const details=(title,content)=>`<details class="panel"><summary>${esc(title)}</summary>${content}</details>`;
const select=(name,label,entries,value='')=>`<label>${esc(label)}<select name="${esc(name)}">${entries.map(([key,label])=>
 `<option value="${esc(key)}"${key===value?' selected':''}>${esc(label)}</option>`).join('')}</select></label>`;
const table=(head,rows)=>rows.length?`<div class="admin-table" tabindex="0"><table><thead><tr>${head.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
 <tbody>${rows.map(row=>'<tr>'+row.map(cell=>'<td>'+cell+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`:'<p>Nenhum registro.</p>';
const fields=(row={})=>[
 ['name','Nome da empresa',row.name],['cnpj','CNPJ',row.cnpj],['segment','Segmento',row.segment],
 ...Object.entries(profileFields).map(([key,label])=>[key,label,row.profile?.[key]])
];
const libraryUrl=root+'/biblioteca';
const formatScore=rows=>rows.filter(row=>row.score!==null).length===Object.keys(pillars).length
 ? String(Math.round(rows.reduce((sum,row)=>sum+row.score,0)/rows.length)) : 'A avaliar';
const scoreBand=score=>score==='A avaliar'?score:Number(score)<50?'0 a 49':Number(score)<75?'50 a 74':'75 a 100';
const crmLink=row=>crmEnabled?link('/admin/crm?'+new URLSearchParams({workspace:row.workspace_id,empresa:row.id}),'Abrir no CRM'):'';
const sourceSelect=(data,name='source',value='')=>select(name,'Evidência',[['','Selecione'],...data.map(row=>[row.id,row.occurred_on+' · '+row.title])],value);
const dateLabel=value=>value?localDate(value):absent;
function sourceReference(reference){
 try{
  const parsed=new URL(reference);
  if(['https:','http:'].includes(parsed.protocol)&&!parsed.username&&!parsed.password)return link(parsed.href,reference);
 }catch{}
 return esc(reference);
}

function companyIndex(req,res){
 const allRows=companies(defaultWorkspace);
 const active=allRows.filter(row=>row.project_id&&!row.paused);
 const byId=new Map(allRows.map(row=>[row.id,row]));
 const scores=new Map();
 for(const row of all('SELECT company_id,score FROM company_assessments WHERE workspace_id=?',defaultWorkspace)){
  const values=scores.get(row.company_id)||[];
  values.push(row);
  scores.set(row.company_id,values);
 }
 const scoreFor=row=>formatScore(scores.get(row.id)||[]);
 const open=all(`SELECT a.company_id,a.title,a.due_on,a.priority FROM company_actions a JOIN crm_companies c
  ON c.workspace_id=a.workspace_id AND c.id=a.company_id WHERE a.workspace_id=? AND a.status<>'done' AND c.archived_at IS NULL ORDER BY a.due_on`,defaultWorkspace);
 const overdue=open.filter(row=>row.due_on<today());
 const upcoming=active.flatMap(row=>{
  const start=read(row.project_id,'videoCall')?.data.start;
  return start&&Date.parse(start)>Date.now()?[{row,start}]:[];
 }).sort((a,b)=>a.start.localeCompare(b.start));
 const opportunities=all(`SELECT company_id,id,title,occurred_on FROM company_sources WHERE workspace_id=? AND kind='opportunity'
  ORDER BY occurred_on DESC LIMIT 100`,defaultWorkspace).filter(row=>byId.has(row.company_id));
 const attention=overdue.filter(row=>row.priority==='high');
 const metrics=all(`SELECT company_id,name,unit,period,value FROM company_metrics WHERE workspace_id=? ORDER BY period DESC LIMIT 100`,
  defaultWorkspace).filter(row=>byId.has(row.company_id));
 const segmentList=[...new Set(allRows.map(row=>row.segment))].filter(Boolean).sort();
 const q=normalized(clean(req.query.q));
 const segment=clean(req.query.segment,120);
 const classification=clean(req.query.classification,30);
 const rows=allRows.filter(row=>!segment||row.segment===segment).filter(row=>!classification||row.classification===classification)
  .filter(row=>q.split(' ').every(word=>normalized([row.name,row.legal_name,row.cnpj,row.profile.entrepreneur,...row.contacts].join(' ')).includes(word))||
   q&&row.cnpj&&normalized(row.cnpj)===q.replace(/[.\/-]/g,''));
 const group=(label,key)=>panel(label,table([label,'Empresas'],Object.entries(Object.groupBy(allRows,key)).map(([name,list])=>[esc(name),list.length])));
 const cards=[['Empresas cadastradas',allRows.length],['Projetos ativos',active.length],['Ações em aberto',open.length],
  ['Ações atrasadas',overdue.length],['Próximas reuniões',upcoming.length],['Empresas com ações críticas atrasadas',new Set(attention.map(row=>row.company_id)).size]];
 const dashboard=`<div class="admin-stats">${cards.map(([label,value])=>`<div class="panel"><strong>${value}</strong><p>${label}</p></div>`).join('')}</div>`;
 const filters=`<form class="admin-filters" method="get" action="${root}">${input('q','Empresa, empresário, contato ou CNPJ',clean(req.query.q),'search',false)}
  ${select('segment','Segmento',[['','Todos'],...segmentList.map(name=>[name,name])],segment)}
  ${select('classification','Situação',[['','Todas'],...Object.entries(classifications)],classification)}${button('Buscar')}</form>`;
 const nameLink=id=>link(url(id),byId.get(id).name);
 page(res,'Inteligência empresarial',
  `<p>${link('/admin/empresas','Empresas do portal')} · ${link(root+'/nova','Cadastrar empresa')} · ${link(libraryUrl,'Biblioteca por segmento')}</p>`+
  panel('Empresas',filters+table(['Empresa','Decisor','Segmento','Classificação','Maturidade'],rows.map(row=>[
   nameLink(row.id),show(row.profile.entrepreneur),show(row.segment),show(classifications[row.classification]),esc(scoreFor(row))
  ])))+dashboard+group('Por segmento',row=>row.segment||absent)+group('Por maturidade',row=>scoreBand(scoreFor(row)))+
  panel('Atenção imediata',table(['Empresa','Ação prioritária','Prazo'],attention.map(row=>[nameLink(row.company_id),esc(row.title),dateLabel(row.due_on)])))+
  panel('Próximas reuniões',table(['Empresa','Horário em São Paulo'],upcoming.map(({row,start})=>[nameLink(row.id),
   esc(new Date(start).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}))])))+
  panel('Oportunidades identificadas',table(['Empresa','Oportunidade','Data'],opportunities.map(row=>[
   nameLink(row.company_id),link(url(row.company_id)+'/fontes/'+row.id,row.title),dateLabel(row.occurred_on)
  ])))+panel('Indicadores recentes',table(['Empresa','Indicador','Período','Valor'],metrics.map(row=>[
   nameLink(row.company_id),esc(row.name),dateLabel(row.period),esc(row.value+' '+row.unit)
  ]))));
}

function profileForm(res,row){
 return res.locals.form(row?url(row.id)+'/perfil':root+'/nova',
  fields(row).map(([key,label,value])=>key==='name'||key==='cnpj'||key==='segment'?
   input(key,label,value,'text',key==='name'):area(key,label,value,false)).join('')+
  select('classification','Classificação',[['',absent],...Object.entries(classifications)],row?.classification||'')+
  input('reference','Origem da atualização e referência da autorização')+button('Salvar ficha'));
}
function libraryEntries(workspace,segment){
 return all(`SELECT * FROM intelligence_library WHERE workspace_id=? AND (?='' OR segment=?)
  ORDER BY segment,at DESC,id`,workspace,segment,segment);
}
function libraryTable(entries){
 return table(['Segmento','Tipo','Aprendizado','Evidência anonimizada'],entries.map(row=>[
  esc(row.segment),esc(row.kind),esc(row.title+' — '+row.summary),esc(row.evidence)
 ]));
}
function profileView(req,res,answer){
 const row=req.intelligenceCompany;
 const scope=req.intelligenceScope;
 const target=url(row.id);
 const timeline=sources(scope);
 const evaluations=assessments(scope);
 const actions=actionsFor(scope);
 const lastMeeting=timeline.find(item=>item.kind==='meeting'&&item.occurred_on<=today());
 const nextAction=actions.filter(item=>item.status!=='done').sort((a,b)=>a.due_on.localeCompare(b.due_on))[0];
 const metrics=all('SELECT * FROM company_metrics WHERE workspace_id=? AND company_id=? ORDER BY name,unit,period DESC',...scope);
 const audit=all(`SELECT actor,operation,at,detail FROM company_intelligence_history
  WHERE workspace_id=? AND company_id=? ORDER BY id DESC LIMIT 50`,...scope);
 const projectLink=row.project_id?link('/admin/projetos/'+encodeURIComponent(row.project_id),'Abrir projeto do portal'):'';
 const clientDiagnostic=row.project_id?read(row.project_id,'diagnostic')?.data:null;
 const clientQuestionnaire=row.project_id?panel('Questionário do cliente',
  `<p>${show(diagnosticStatuses[clientDiagnostic?.status]||'Ainda não iniciado')}</p>
   <p>${link('/admin/projetos/'+encodeURIComponent(row.project_id)+'/diagnostico','Abrir diagnóstico comercial')}</p>`):'';
 const projectDocs=row.project_id?link('/admin/projetos/'+encodeURIComponent(row.project_id)+'/documentos','Documentos do projeto'):'';
 const profile=panel('Ficha',`<dl>${fields(row).map(([key,label,value])=>`<dt>${label}</dt><dd>${show(value??(key==='city'?row.location:undefined))}</dd>`).join('')}
  <dt>Classificação</dt><dd>${show(classifications[row.classification])}</dd><dt>Maturidade geral</dt><dd>${esc(formatScore(evaluations))}</dd>
  <dt>Última atualização da ficha</dt><dd>${show(row.updated_at)}</dd>
  <dt>Última reunião registrada</dt><dd>${lastMeeting?link(target+'/fontes/'+lastMeeting.id,dateLabel(lastMeeting.occurred_on)+' · '+lastMeeting.title):absent}</dd>
  <dt>Próxima ação do plano</dt><dd>${nextAction?link(target+'#plano',dateLabel(nextAction.due_on)+' · '+nextAction.title):absent}</dd></dl>`)+details('Editar ficha',profileForm(res,row));
 const sourceFields=select('kind','Tipo',Object.entries(sourceKinds))+
  input('title','Título')+input('date','Data da fonte',undefined,'date')+input('reference','Origem (projeto, conversa, documento ou URL)')+
  input('authorization','Referência da autorização de reutilização')+
  '<label><input type="checkbox" name="aiAllowed"> Autorização específica para enviar trechos desta fonte à OpenAI.</label>';
 const timelinePanel=panel('Histórico e documentos',
  table(['Data','Tipo','Registro','Origem'],timeline.map(item=>[dateLabel(item.occurred_on),esc(sourceKinds[item.kind]),
   link(target+'/fontes/'+item.id,item.title),sourceReference(item.reference)]))+
  details('Registrar histórico',res.locals.form(target+'/fontes',sourceFields+area('content','Conteúdo autorizado')+button('Registrar')))+
  details('Importar documento',`<p>PDF textual, TXT, Markdown ou CSV UTF-8. Até 2 MB e 180 mil caracteres. O sistema guarda o texto extraído.</p>
   <form method="post" action="${target}/importar" enctype="multipart/form-data">
   <input type="hidden" name="_csrf" value="${esc(res.locals.csrf)}">${sourceFields}
   <label>Arquivo<input name="file" type="file" accept=".pdf,.txt,.md,.csv" required></label>${button('Importar')}</form>`));
 const diagnostic=panel('Diagnóstico STAR 90',`<p>Cada critério observado vale 25 pontos. Quando faltar evidência para um critério, o pilar fica a avaliar.</p>`+
  Object.entries(pillars).map(([key,[label,...criteria]])=>{
   const current=evaluations.find(item=>item.pillar===key);
   const checks=JSON.parse(current?.checks||'[]');
   return details(label+' · '+(current?.score!=null?current.score+'/100':'A avaliar'),
    res.locals.form(target+'/avaliar',`<input type="hidden" name="pillar" value="${key}">`+
     criteria.map((criterion,index)=>select('check'+(index+1),criterion,[['unknown','A avaliar'],['yes','Cumprido'],['no','Não cumprido']],checks[index]||'unknown')).join('')+
     sourceSelect(timeline,'source',current?.source_id)+area('justification','Justificativa baseada na evidência',current?.justification)+button('Salvar avaliação')));
  }).join(''));
 const plans=panel('Plano de ação STAR 90',
  res.locals.form(target+'/plano',input('start','Início do ciclo',today(),'date')+button('Gerar plano de 90 dias'))+
  Object.entries(Object.groupBy(actions,item=>item.starts_on)).map(([start,items])=>
   details('Ciclo iniciado em '+dateLabel(start),phases.map((phase,index)=>`<h3>Dias ${index*30+1} a ${(index+1)*30} · ${phase}</h3>`+
    items.filter(item=>item.phase===index+1).map(item=>details(item.title+' · '+dateLabel(item.due_on)+' · '+
     (item.due_on<today()&&item.status!=='done'?'Atrasada':actionStatuses[item.status]),res.locals.form(target+'/acoes/'+item.id,
      input('title','Ação',item.title)+input('responsible','Responsável',item.responsible||'','text',false)+input('due','Prazo',item.due_on,'date')+
      select('priority','Prioridade',Object.entries(priorities),item.priority)+input('metric','Indicador',item.metric)+input('expected','Resultado esperado',item.expected)+
      select('status','Status',Object.entries(actionStatuses),item.status)+sourceSelect(timeline,'evidence',item.evidence_id)+button('Salvar ação')))).join('')
   ).join(''))).join(''));
 const indicators=panel('Indicadores, faturamento e ticket médio',table(['Indicador','Período','Valor','Fonte'],metrics.map(item=>[
  esc(item.name),dateLabel(item.period),esc(item.value+' '+item.unit),link(target+'/fontes/'+item.source_id,'Consultar evidência')
 ]))+details('Registrar indicador',res.locals.form(target+'/indicador',input('name','Indicador')+input('unit','Unidade')+
  input('period','Data de referência',undefined,'date')+input('value','Valor')+sourceSelect(timeline)+button('Salvar indicador'))));
 const assistant=panel('Assistente consultivo',res.locals.form(target+'/perguntar',area('question','Pergunta')+
  '<p>A consulta pode enviar à OpenAI trechos autorizados, indicadores vinculados, resumos de ações em aberto e aprendizados anonimizados do segmento.</p>'+
  input('authorization','Referência da autorização para enviar esse contexto à OpenAI')+button('Consultar')+
  ' <button class="admin-secondary" name="suggest" value="1" formnovalidate>Sugerir estratégias do segmento</button>')+
  (answer?.error?`<p role="status">${esc(answer.error)}</p>`:answer?.answer?Object.entries({facts:'Fatos',hypotheses:'Hipóteses',recommendations:'Recomendações'}).map(([key,label])=>
   `<h3>${label}</h3><ul>${answer.answer[key].map(item=>`<li>${esc(item.text)} ${item.references.map(ref=>ref.kind==='action'?
    link(target+'#plano',evidenceLabel(ref)):ref.kind==='library'?link(libraryUrl,evidenceLabel(ref)):link(target+'/fontes/'+ref.id,evidenceLabel(ref))).join(' · ')}</li>`).join('')||'<li>Sem itens sustentados pelas fontes.</li>'}</ul>`).join(''):''));
 const knowledge=row.segment?panel('Experiências anonimizadas do segmento',libraryTable(libraryEntries(scope[0],row.segment))):'';
 page(res,row.name,`<p>${[link(root,'Voltar à inteligência empresarial'),projectLink,projectDocs,crmLink(row),link(target+'/relatorio','Exportar PDF')].filter(Boolean).join(' · ')}</p>`+
  profile+clientQuestionnaire+timelinePanel+diagnostic+indicators+`<div id="plano">${plans}</div>`+assistant+knowledge+
  details('Alterações recentes',table(['Data','Autor','Alteração','Origem ou evidência'],audit.map(item=>{
   const detail=JSON.parse(item.detail);
   return [esc(item.at),esc(item.actor),esc(item.operation),show(detail.reference||detail.source||detail.evidence)];
  }))));
}

function report(req,res){
 const row=req.intelligenceCompany;
 const scope=req.intelligenceScope;
 const value=text=>String(text||absent);
 const evaluations=assessments(scope);
 const timeline=sources(scope);
 const references=new Map(timeline.map(item=>[item.id,item.reference]));
 const metrics=all('SELECT * FROM company_metrics WHERE workspace_id=? AND company_id=? ORDER BY period DESC',...scope);
 sendPdf(res,[
  ['Relatório empresarial STAR 90',[
   ...fields(row).map(([,label,text])=>label+': '+value(text)),
   'Classificação: '+value(classifications[row.classification]),'Maturidade geral: '+formatScore(evaluations),
   'Última atualização: '+value(row.updated_at)
  ]],
  ['Diagnóstico',Object.entries(pillars).map(([key,[label]])=>{
   const assessment=evaluations.find(item=>item.pillar===key);
   return label+': '+(assessment?.score!=null?assessment.score+'/100 — '+assessment.justification+
    ' — Origem: '+references.get(assessment.source_id):'A avaliar');
  })],
  ['Histórico e documentos',timeline.map(item=>dateLabel(item.occurred_on)+' · '+sourceKinds[item.kind]+' · '+item.title+' · '+item.reference)],
  ['Indicadores',metrics.map(item=>dateLabel(item.period)+' · '+item.name+' · '+item.value+' '+item.unit+' · '+references.get(item.source_id))],
  ['Plano de ação',actionsFor(scope).map(item=>[
   phases[item.phase-1],item.title,'Prazo: '+dateLabel(item.due_on),'Responsável: '+value(item.responsible),
   'Prioridade: '+priorities[item.priority],'Indicador: '+item.metric,'Resultado esperado: '+item.expected,
   'Status: '+actionStatuses[item.status],'Evidência: '+value(references.get(item.evidence_id))
  ].join(' · '))]
 ]);
}
const limited=limit=>rateLimit({windowMs:15*60_000,limit,handler:(_req,res)=>res.status(429).send('Limite temporário atingido. Tente mais tarde.')});

export function companyIntelligence(app){
 app.use(root,(_req,res,next)=>{
  if(!get('SELECT 1 FROM crm_workspaces WHERE id=? AND active=1',defaultWorkspace))return res.sendStatus(404);
  next();
 });
 app.get(root,companyIndex);
 app.get(root+'/nova',(_req,res)=>page(res,'Cadastrar empresa',profileForm(res)));
 app.post(root+'/nova',(req,res)=>{
  const outcome=saveProfile(defaultWorkspace,null,req.user.email,req.body||{});
  return typeof outcome==='string'?res.locals.go(root+'/nova',outcome):res.locals.go(url(outcome.id),'Empresa cadastrada.');
 });
 app.get(libraryUrl,(req,res)=>{
  const segment=clean(req.query.segment,120);
  page(res,'Biblioteca por segmento',`<p>${link(root,'Voltar à inteligência empresarial')}</p>`+
   `<form method="get" class="admin-filters">${input('segment','Segmento',segment,'search',false)}${button('Filtrar')}</form>`+
   libraryTable(libraryEntries(defaultWorkspace,segment))+
   details('Publicar aprendizado anonimizado',res.locals.form(libraryUrl,
    input('segment','Segmento')+select('kind','Tipo',libraryKinds.map(kind=>[kind,kind]))+input('title','Título')+
    area('summary','Aprendizado generalizado')+area('evidence','Evidência anonimizada')+
    input('authorization','Referência interna da autorização')+
    '<label><input type="checkbox" name="reviewed" required> Revisei a autorização e removi identificadores diretos e indiretos. A autorização contempla reutilização e processamento pela OpenAI quando a IA estiver habilitada.</label>'+button('Publicar na biblioteca'))));
 });
 app.post(libraryUrl,(req,res)=>{
  const body=req.body||{};
  const record=['segment','title','summary','evidence','authorization'].map(key=>clean(body[key],['summary','evidence'].includes(key)?2000:300));
  if(record.some(value=>!value)||!libraryKinds.includes(body.kind)||body.reviewed!=='on')
   return res.locals.go(libraryUrl,'Confirme a anonimização e informe tipo, segmento, aprendizado, evidência e autorização.');
  const [segment,title,summary,evidence,authorization]=record;
  run('INSERT INTO intelligence_library(workspace_id,id,segment,kind,title,summary,evidence,authorization,actor) VALUES (?,?,?,?,?,?,?,?,?)',
   defaultWorkspace,randomUUID(),segment,body.kind,title,summary,evidence,authorization,req.user.email);
  res.locals.go(libraryUrl,'Aprendizado publicado.');
 });
 app.use(root+'/:company',(req,res,next)=>{
  const scope=[defaultWorkspace,req.params.company];
  const record=company(scope);
  if(!record||record.archived_at)return res.sendStatus(404);
  req.intelligenceScope=scope;
  req.intelligenceCompany=record;
  next();
 });
 const post=(suffix,operation)=>app.post(root+'/:company'+suffix,(req,res)=>{
  const outcome=operation(req.intelligenceScope,req.user.email,req.body||{},req);
  res.locals.go(url(req.intelligenceCompany.id),typeof outcome==='string'?outcome:'Ficha atualizada.');
 });
 app.get(root+'/:company',(req,res)=>profileView(req,res));
 post('/perfil',([workspace,id],actor,body)=>saveProfile(workspace,id,actor,body));
 post('/fontes',(scope,actor,body)=>saveSource(scope,actor,body));
 post('/avaliar',assess);
 post('/plano',(scope,actor,body)=>generatePlan(scope,actor,typeof body.start==='string'?body.start:''));
 post('/acoes/:action',(scope,actor,body,req)=>updateAction(scope,actor,req.params.action,body));
 post('/indicador',saveMetric);
 app.post(root+'/:company/importar',limited(12),async(req,res)=>{
  if(!req.is('multipart/form-data'))return res.sendStatus(415);
  const target=url(req.intelligenceCompany.id);
  let parsed;
  try{parsed=await parseUpload(req);}
  catch{return res.locals.go(target,'Envie um arquivo válido de até 2 MB.');}
  const {body,file}=parsed;
  if(!req.session.csrf||!same(body._csrf,req.session.csrf))return res.sendStatus(403);
  let text;
  try{text=await extractUpload(file);}
  catch{return res.locals.go(target,'Não foi possível ler o arquivo. Confira o formato ou exporte uma versão em texto.');}
  return res.locals.go(target,saveSource(req.intelligenceScope,req.user.email,body,{name:file.name,text}));
 });
 app.post(root+'/:company/perguntar',limited(12),async(req,res)=>{
  const question=req.body?.suggest==='1'
   ?'Quais estratégias são aplicáveis a esta empresa com base em aprendizados anonimizados do segmento? Indique condições para testar cada sugestão.'
   :clean(req.body?.question,2000);
  const authorization=clean(req.body?.authorization,300);
  if(!question)return profileView(req,res,{error:'Informe uma pergunta.'});
  profileView(req,res,await answerQuestion(req.intelligenceScope,question,authorization,req.user.email));
 });
 app.get(root+'/:company/fontes/:source',(req,res)=>{
  const item=source(req.intelligenceScope,req.params.source);
  if(!item)return res.sendStatus(404);
  page(res,item.title,`<p>${link(url(req.intelligenceCompany.id),'Voltar à ficha')}</p>`+
   panel(sourceKinds[item.kind],`<p>${dateLabel(item.occurred_on)} · ${sourceReference(item.reference)}</p>
    <p>Autorização: ${esc(item.authorization)}</p>${item.filename?`<p>Arquivo de origem: ${esc(item.filename)}</p>`:''}
    <p class="document-note">${esc(item.content)}</p>`));
 });
 app.get(root+'/:company/relatorio',report);
}
