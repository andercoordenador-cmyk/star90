import {randomUUID} from 'node:crypto';
import {all,get,read,save,tx} from './db.js';
import {dateOK,localDate,today} from './method.js';
import {area,button,esc,input} from './view.js';

const path='/admin/entregas';
const deliveryKind='monthlyDelivery';
const ruleKind='monthlyDeliveryRule';
const states={
 pending:'A fazer', doing:'Em andamento', waiting:'Aguardando cliente',
 done:'Entregue', canceled:'Cancelada'
};
const statesEntries=Object.entries(states);
const text=(value,length=300)=>typeof value==='string'?value.trim().slice(0,length):'';
const validMonth=value=>typeof value==='string'&&/^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/.test(value);
const isState=value=>typeof value==='string'&&Object.hasOwn(states,value);
const open=item=>!['done','canceled'].includes(item.status);
const hidden=(name,value)=>`<input type="hidden" name="${name}" value="${esc(value)}">`;
const select=(name,label,options,value,required=false)=>`<label>${esc(label)}<select name="${name}"${required?' required':''}>${options.map(([key,title])=>`<option value="${esc(key)}"${value===key?' selected':''}>${esc(title)}</option>`).join('')}</select></label>`;
const anchor=(href,label,cls='admin-action')=>`<a class="${cls}" href="${esc(href)}">${esc(label)}</a>`;
const to=(filters,extra={},hash='')=>{
 const url=new URLSearchParams({...filters,...extra});
 for(const [key,value] of Object.entries({...filters,...extra}))if(!value)url.delete(key);
 return path+'?'+url.toString()+hash;
};
const panel=(title,body,id='')=>`<section class="panel admin-panel"${id?` id="${id}"`:''}><div class="admin-panel-head"><h2>${title}</h2></div>${body}</section>`;
const empty=message=>`<p class="muted">${esc(message)}</p>`;
const joinCompanies=(kind,company='')=>all(`
 SELECT r.project,r.key,r.data,p.name,p.paused FROM records r
 JOIN projects p ON p.id=r.project
 WHERE r.kind=? AND (?='' OR r.project=?)
 ORDER BY p.name COLLATE NOCASE,r.key`,kind,company,company).map(row=>({
  ...JSON.parse(row.data),id:row.key,company:row.project,name:row.name,paused:row.paused
 }));
const filtersFrom=(source,fallback)=>({
 mes:validMonth(source.mes)?source.mes:fallback,
 empresa:text(source.empresa),
 responsavel:text(source.responsavel),
 situacao:isState(source.situacao)?source.situacao:''
});
function load(req){
 const day=today();
 const filters=filtersFrom(req.query,day.slice(0,7));
 const companies=all('SELECT id,name,paused FROM projects ORDER BY name COLLATE NOCASE,id');
 const deliveries=joinCompanies(deliveryKind,filters.empresa);
 const owners=[...new Set(deliveries.map(d=>d.owner).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 const filtered=deliveries.filter(d=>(!filters.responsavel||d.owner===filters.responsavel)&&(!filters.situacao||d.status===filters.situacao));
 filtered.sort((a,b)=>a.due.localeCompare(b.due)||a.title.localeCompare(b.title,'pt-BR'));
 const monthly=filtered.filter(d=>d.month===filters.mes);
 const overdue=filtered.filter(d=>d.month<filters.mes&&open(d)&&d.due<day);
 return {day,filters,companies,deliveries,owners,monthly,overdue};
}

function deliveryForm(res,state,item){
 const {filters,companies}=state;
 const companyOpts=[['','Selecione'],...companies.map(c=>[c.id,c.name+(c.paused?' (inativa)':'')])];
 const company=item?hidden('empresa',item.company):select('empresa','Empresa',companyOpts,filters.empresa,true);
 return res.locals.form(path+'/salvar',
  hidden('mes',filters.mes)+(item?hidden('id',item.id):'')+company+
  input('title','O que precisa entregar?',item?.title)+input('owner','Responsável',item?.owner,'text',false)+
  input('due','Prazo',item?.due,'date')+select('status','Situação',statesEntries,item?.status||'pending')+
  input('nextAction','Próxima ação',item?.nextAction,'text',false)+
  area('notes','Observações',item?.notes,false)+button(item?'Salvar alterações':'Adicionar entrega'),
  'company-profile-form');
}
function ruleForm(res,state,rule){
 const {filters,companies}=state;
 const companyOpts=[['','Selecione'],...companies.map(c=>[c.id,c.name+(c.paused?' (inativa)':'')])];
 return res.locals.form(path+'/recorrencia',
  hidden('mes',filters.mes)+(rule?hidden('id',rule.id)+hidden('empresa',rule.company):select('empresa','Empresa',companyOpts,filters.empresa,true))+
  input('title','Entrega mensal',rule?.title)+input('owner','Responsável',rule?.owner,'text',false)+
  '<label>Dia do vencimento<input type="number" name="day" min="1" max="31" value="'+esc(rule?.day??'')+'" required></label>'+
  input('start','Começa em',rule?.start||filters.mes,'month')+input('end','Termina em',rule?.end,'month',false)+
  select('enabled','Situação',[['yes','Ativa'],['no','Pausada']],rule?.enabled===false?'no':'yes')+
  input('nextAction','Próxima ação',rule?.nextAction,'text',false)+area('notes','Observações',rule?.notes,false)+
  button(rule?'Salvar recorrência':'Adicionar recorrência'),'company-profile-form');
}

function deliveryList(rows,filters,day){
 if(!rows.length)return empty('Nenhuma entrega para mostrar.');
 return `<ul class="admin-list">${rows.map(d=>{
  const late=open(d)&&d.due<day?' · Atrasada':'';
  const done=d.doneAt?' · Concluída em '+localDate(d.doneAt):'';
  const edit=to(filters,{editar:d.id,origem:d.company},'#editar');
  return `<li><div><strong>${esc(d.title)}</strong><div class="admin-meta">${anchor('/admin/projetos/'+encodeURIComponent(d.company),d.name)} · ${esc(d.owner||'Sem responsável')}</div>
  <div class="admin-meta">${esc('Prazo '+localDate(d.due)+' · '+states[d.status]+late+done)}</div>
  ${d.nextAction?`<div>${esc('Próxima ação: '+d.nextAction)}</div>`:''}</div>${anchor(edit,'Editar entrega')}</li>`;
 }).join('')}</ul>`;
}
function view(req,res){
 const state=load(req);
 const {day,filters,companies,deliveries,owners,monthly,overdue}=state;
 const rules=joinCompanies(ruleKind,filters.empresa);
 const edit=deliveries.find(d=>d.id===req.query.editar&&d.company===req.query.origem);
 const rule=rules.find(r=>r.id===req.query.regra&&r.company===req.query.origem);
 const planned=new Set(deliveries.filter(d=>d.month===filters.mes&&d.status!=='canceled').map(d=>d.company));
 const unplanned=companies.filter(c=>!c.paused&&(!filters.empresa||c.id===filters.empresa)&&!planned.has(c.id));
 const period=new Date(day+'T00:00:00Z');
 period.setUTCDate(period.getUTCDate()+7);
 const weekEnd=period.toISOString().slice(0,10);
 const stats=[
  ['Entregas do mês',monthly.filter(d=>d.status!=='canceled').length],
  ['Vencem nos próximos 7 dias',monthly.filter(d=>open(d)&&d.due>=day&&d.due<=weekEnd).length],
  ['Atrasadas',monthly.filter(d=>open(d)&&d.due<day).length+overdue.length],
  ['Entregues',monthly.filter(d=>d.status==='done').length]
 ].map(([label,n])=>`<div class="panel admin-stat"><span>${label}</span><strong>${n}</strong></div>`).join('');
 const form=`<form class="admin-filters" action="${path}">
 ${input('mes','Mês',filters.mes,'month')}
 ${select('empresa','Empresa',[['','Todas'],...companies.map(c=>[c.id,c.name])],filters.empresa)}
 ${select('responsavel','Responsável',[['','Todos'],...owners.map(o=>[o,o])],filters.responsavel)}
 ${select('situacao','Situação',[['','Todas'],...statesEntries],filters.situacao)}
 <button class="admin-secondary">Aplicar filtros</button></form>`;
 const generation=res.locals.form(path+'/gerar',hidden('mes',filters.mes)+hidden('empresa',filters.empresa)+button('Gerar entregas do mês'),'');
 const ruleList=rules.length?`<ul class="admin-list">${rules.map(r=>`<li><div><strong>${esc(r.title)}</strong><div class="admin-meta">${esc(r.name+' · Dia '+r.day+' · '+(r.enabled?'Ativa':'Pausada'))}</div></div>${anchor(to(filters,{regra:r.id,origem:r.company},'#recorrencias'),'Editar recorrência')}</li>`).join('')}</ul>`:empty('Nenhuma recorrência cadastrada.');
 const unplannedList=unplanned.length?`<ul class="admin-list">${unplanned.map(c=>`<li><strong>${esc(c.name)}</strong>${anchor(to({mes:filters.mes,empresa:c.id},{},'#editar'),'Planejar entrega')}</li>`).join('')}</ul>`:empty('Nenhuma empresa ativa sem entrega prevista para o mês.');
 res.locals.page('Entregas mensais',`<section class="admin-content"><div class="wrap">
 <div class="admin-heading"><h1>Entregas mensais</h1>${anchor('#editar','Nova entrega','button')}</div>
 ${form}
 <div class="admin-split">${stats}</div>
 ${panel('Entregas do mês',deliveryList(monthly,filters,day)+anchor(to(filters,{exportar:'csv'}),'Baixar CSV do mês'))}
 ${panel('Atrasos de meses anteriores',deliveryList(overdue,filters,day))}
 ${panel('Empresas ativas sem entrega no mês',unplannedList)}
 ${panel(edit?'Editar entrega':'Nova entrega',companies.length?deliveryForm(res,state,edit):empty('Cadastre uma empresa antes de adicionar entregas.')+anchor('/admin/empresas?nova=1#cadastro','Cadastrar empresa'),'editar')}
 ${panel('Recorrências mensais',empty('Gere as entregas das regras ativas para o mês selecionado.')+generation+ruleList+(companies.length?ruleForm(res,state,rule):''),'recorrencias')}
 </div></section>`);
}

const csvCell=value=>{
 const string=String(value??'');
 return '"'+(/^[\t\r\n]|^\s*[=+\-@]/.test(string)?"'":"")+string.replaceAll('"','""')+'"';
};
function exportCsv(req,res){
 const {monthly,filters}=load(req);
 const headings=['Empresa','Entrega','Responsável','Prazo','Situação','Próxima ação','Concluída em','Observações'];
 const rows=monthly.map(d=>[d.name,d.title,d.owner,d.due,states[d.status],d.nextAction,d.doneAt,d.notes]);
 const csv=[headings,...rows].map(row=>row.map(csvCell).join(';')).join('\r\n');
 res.attachment('entregas-'+filters.mes+'.csv').type('text/csv').send('\uFEFF'+csv+'\r\n');
}

function saveDelivery(req,res){
 const {body}=req;
 const company=text(body.empresa),id=text(body.id),month=text(body.mes);
 const original=id?read(company,deliveryKind,id)?.data:null;
 const back=to({mes:month,empresa:company},id?{editar:id,origem:company}:{},'#editar');
 if(!get('SELECT id FROM projects WHERE id=?',company)||(id&&!original))return res.sendStatus(404);
 const title=text(body.title),due=text(body.due),status=text(body.status);
 if(!title||!dateOK(due)||!validMonth(month)||!isState(status))return res.locals.go(back,'Confira o título, o mês, o prazo e a situação da entrega.');
 const data={
  month:original?.month||month,title,due,status,
  owner:text(body.owner),nextAction:text(body.nextAction),notes:text(body.notes,2000),
  doneAt:status==='done'?(original?.doneAt||today()):''
 };
 save(company,deliveryKind,id||randomUUID(),data,req.user.email);
 res.locals.go(to({mes:month,empresa:company}),'Entrega salva.');
}
function saveRule(req,res){
 const {body}=req;
 const company=text(body.empresa),id=text(body.id),month=text(body.mes);
 const back=to({mes:month,empresa:company},id?{regra:id,origem:company}:{},'#recorrencias');
 if(!get('SELECT id FROM projects WHERE id=?',company)||(id&&!read(company,ruleKind,id)))return res.sendStatus(404);
 const title=text(body.title),start=text(body.start),end=text(body.end),rawDay=text(body.day),day=Number(rawDay);
 if(!title||!validMonth(start)||(end&&(!validMonth(end)||end<start))||!/^\d{1,2}$/.test(rawDay)||day<1||day>31||
  !['yes','no'].includes(body.enabled))return res.locals.go(back,'Confira o título, o dia do vencimento e os meses da recorrência.');
 const rule={title,start,end,day,enabled:body.enabled==='yes',owner:text(body.owner),
  nextAction:text(body.nextAction),notes:text(body.notes,2000)};
 save(company,ruleKind,id||randomUUID(),rule,req.user.email);
 res.locals.go(to({mes:month,empresa:company},{},'#recorrencias'),'Recorrência salva.');
}
function generate(req,res){
 const month=text(req.body.mes),company=text(req.body.empresa);
 if(!validMonth(month))return res.locals.go(path,'Selecione um mês válido.');
 const lastDate=new Date(month+'-01T00:00:00Z');
 lastDate.setUTCMonth(lastDate.getUTCMonth()+1,0);
 const last=lastDate.getUTCDate();
 const result=tx(()=>{
  const rules=joinCompanies(ruleKind,company).filter(r=>r.enabled&&!r.paused&&r.start<=month&&(!r.end||r.end>=month));
  let created=0;
  for(const r of rules){
   const id=r.id+'-'+month;
   if(read(r.company,deliveryKind,id))continue;
   const due=month+'-'+String(Math.min(r.day,last)).padStart(2,'0');
   save(r.company,deliveryKind,id,{month,due,status:'pending',title:r.title,owner:r.owner,nextAction:r.nextAction,notes:r.notes,doneAt:''},req.user.email);
   created++;
  }
  return {created,existing:rules.length-created};
 });
 const notice=result.created||result.existing?`${result.created} criada(s) · ${result.existing} já existente(s).`:'Nenhuma recorrência ativa para este mês.';
 res.locals.go(to({mes:month,empresa:company}),notice);
}

export function monthlyDeliveries(app){
 app.get(path,(req,res)=>req.query.exportar==='csv'?exportCsv(req,res):view(req,res));
 app.post(path+'/salvar',saveDelivery);
 app.post(path+'/recorrencia',saveRule);
 app.post(path+'/gerar',generate);
}
