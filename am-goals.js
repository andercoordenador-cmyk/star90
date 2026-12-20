import {randomUUID} from 'node:crypto';
import {all,get,run} from './db.js';
import {dateOK,today} from './method.js';
import {esc,button} from './view.js';

const path='/admin/gestao-comercial';
const labels={diagnostic:'Diagnóstico vendido',contract:'Implantação assinada',completion:'Implantação concluída'};
const money=cents=>(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const monthOf=value=>typeof value==='string'&&/^20\d\d-(0[1-9]|1[012])$/.test(value)?value:today().slice(0,7);
const list=month=>all('SELECT * FROM am_sales WHERE cancelled=0 AND day BETWEEN ? AND ? ORDER BY day DESC,rowid DESC',month+'-01',month+'-31');

export function totals(rows){
 const count=k=>rows.filter(r=>r.kind===k).length;
 const completed=count('completion');
 const retained=rows.filter(r=>r.kind==='completion'&&r.recurring).length;
 return {diagnostics:count('diagnostic'),contracts:count('contract'),completed,retained,
  sales:rows.reduce((sum,r)=>sum+r.amount,0),
  rate:completed?100*retained/completed:null};
}

function card(title,value,goal,format=String,hint=''){
 const gap=Math.max(0,goal-(value??0));
 return `<article><h2>${title}</h2><strong>${value===null?'—':format(value)}</strong>
 <p>Meta de ${format(goal)}</p><progress aria-label="${title}" max="${goal}" value="${Math.min(value??0,goal)}"></progress>
 <small>${hint||(gap?'Falta atingir '+format(gap):'Meta atingida')}</small></article>`;
}

export function amGoals(app){
 app.get(path,(req,res)=>{
  const month=monthOf(req.query.mes),rows=list(month),t=totals(rows);
  const prospects=all("SELECT id,json_extract(data,'$.name') AS name FROM outbound_prospects WHERE opted_out=0 ORDER BY day DESC,rowid DESC LIMIT 100");
  const renewal=t.completed?`${t.retained} de ${t.completed} concluídas no mês`:'Sem conclusões registradas';
  const entry=res.locals.form(path,`
   <h2>Registrar resultado</h2>
   <p>Use a data da venda, da assinatura ou da conclusão. Registre cada evento uma vez.</p>
   <div class="am-fields">
    <label>Empresa<input required name="company" list="am-names" maxlength="150" placeholder="Escolha ou digite o nome"></label>
    <datalist id="am-names">${prospects.map(p=>`<option value="${esc(p.name)}"></option>`).join('')}</datalist>
    <label>Data<input type="date" name="day" required max="${today()}" value="${month===monthOf(today())?today():''}"></label>
    <label>Resultado<select required name="kind"><option value="">Escolha o evento</option>
    <option value="diagnostic">Diagnóstico vendido · R$ 1.750</option>
    <option value="contract">Implantação assinada · R$ 11.970</option>
    <option value="completion">Conclusão sem recorrência</option>
    <option value="renewed">Conclusão com recorrência</option></select></label>
    <label>Valor diferente do padrão (R$)<input name="amount" inputmode="decimal" placeholder="Opcional, ex. 1500,00"></label>
   </div><p>Para conclusões, deixe o valor vazio. Se a adesão mudar, estorne a conclusão e registre novamente com a data original.</p>
   ${button('Registrar resultado')}`,'panel');
  const history=rows.map(r=>`<li><div><b>${esc(r.company)}</b><br>${r.day.split('-').reverse().join('/')} · ${labels[r.kind]}
   ${r.kind==='completion'?(r.recurring?'com recorrência':'sem recorrência'):money(r.amount)}</div>
   <details><summary>Corrigir</summary>${res.locals.form(path+'/estornar',`<input type="hidden" name="id" value="${esc(r.id)}">${button('Confirmar estorno do indicador')}`,'')}</details></li>`).join('');
  res.locals.page('Gestão Comercial AM',`<section class="admin-content am-goals"><div class="wrap">
   <div class="admin-heading"><h1>Gestão Comercial AM</h1>
   <form method="get" action="${path}"><label>Mês de referência<input type="month" name="mes" value="${month}" required></label>${button('Consultar')}</form></div>
   <div class="am-metrics">
   ${card('Implantações assinadas',t.contracts,4)}
   ${card('Diagnósticos vendidos',t.diagnostics,8)}
   ${card('Novas vendas',t.sales,6188000,money)}
   ${card('Adesão à recorrência',t.rate,50,n=>n.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%',renewal)}
   </div>
   <p>Somente lançamentos deste painel. Novas vendas somam diagnósticos e contratos pelo valor integral, sem parcelas ou mensalidades. O financeiro permanece separado.</p>
   <p>Planejamento de entrega · ${t.contracts*48} h de teto contratual dos novos projetos ao longo de 90 dias. Quatro entradas por mês podem exigir até 192 h mensais em média após três ciclos.</p>
   <div class="am-columns"><div>${entry}<section class="panel"><h2>Histórico do mês</h2>${history?'<ul>'+history+'</ul>':'<p>Nenhum resultado lançado neste mês.</p>'}</section></div>
   <aside class="panel"><h2>Prospecção recente</h2><p>Abra a ficha para qualificar a empresa. A lista é independente do mês selecionado.</p>
   <ul>${prospects.slice(0,10).map(p=>`<li><a href="/admin/prospeccao?empresa=${encodeURIComponent(p.id)}#qualificar">${esc(p.name)}</a></li>`).join('')}</ul>
   <a href="/admin/prospeccao">Ver toda a fila →</a></aside></div></div></section>`);
 });
 app.post(path,(req,res)=>{
  const {day,kind,amount=''}=req.body;
  const company=typeof req.body.company==='string'?req.body.company.trim().replace(/\s+/g,' '):'';
  const invalid=()=>res.locals.go(path,'Confira a empresa, o evento, a data e o valor. Para conclusões deixe o valor vazio.');
  if(!company||company.length>150||typeof day!=='string'||!dateOK(day)||day>today()||day<'2000-01-01'||
    typeof kind!=='string'||!(Object.hasOwn(labels,kind)||kind==='renewed')||typeof amount!=='string')return invalid();
  const type=kind==='renewed'?'completion':kind;
  if(amount&&(type==='completion'||!/^\d{1,8}([,.]\d{1,2})?$/.test(amount)))return invalid();
  const cents=amount?Math.round(Number(amount.replace(',','.'))*100):({diagnostic:175000,contract:1197000,completion:0})[type];
  if(!cents&&type!=='completion')return invalid();
  const result=run('INSERT INTO am_sales(id,company,company_key,kind,day,amount,recurring) VALUES(?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
    randomUUID(),company,company.normalize('NFC').toLowerCase(),type,day,cents,Number(kind==='renewed'));
  res.locals.go(path+'?mes='+monthOf(day),result.changes?'Resultado registrado.':'Este evento já existe para a empresa nessa data.');
 });
 app.post(path+'/estornar',(req,res)=>{
  const id=typeof req.body.id==='string'?req.body.id:'';
  const row=get('SELECT day FROM am_sales WHERE id=? AND cancelled=0',id);
  if(!row)return res.locals.go(path,'Lançamento indisponível.');
  run('UPDATE am_sales SET cancelled=1 WHERE id=?',id);
  res.locals.go(path+'?mes='+monthOf(row.day),'Resultado estornado no painel.');
 });
}
