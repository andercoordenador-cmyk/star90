import {all,read,save,tx} from './db.js';
import {today} from './method.js';
import {button,esc,companyPage} from './view.js';

const route='/dashboard';
const kind='salesDashboard';
const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const monthFormat=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'});
const periodValid=value=>typeof value==='string'&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(value);
const periodUrl=(root,period)=>root+'?periodo='+period;
const money=cents=>currency.format(cents/100);
const periodLabel=period=>monthFormat.format(new Date(period+'-01T00:00:00Z'));
const effectiveColor=value=>/^#[0-9a-f]{6}$/i.test(value||'')?value:'#edc678';

function workdaysLeft(period,date){
 const target=new Date(period+'-01T00:00:00Z');
 const current=new Date(date+'T00:00:00Z');
 const cursor=target>current?target:current;
 let remaining=0;
 while(cursor.toISOString().slice(0,7)===period){
  if(cursor.getUTCDay()%6!==0)remaining++;
  cursor.setUTCDate(cursor.getUTCDate()+1);
 }
 return remaining;
}

const metrics=[['opportunities','Oportunidades'],['proposals','Propostas enviadas'],['sales','Vendas fechadas']];
const gap=(goal,sold)=>Math.max(0,goal-sold);
const pace=(pending,days)=>days?money(Math.ceil(pending/days)):'—';
const field=(name,label,value='',step='1')=>`<label>${label}<input type="number" name="${name}" step="${step}" min="0" max="999999999" value="${esc(value)}" required></label>`;
const units=cents=>cents==null?'':(cents/100).toFixed(2);
const sellerRow=seller=>`<div class="sales-seller">
 <label>Vendedor<input name="seller" maxlength="100" value="${esc(seller?.name)}" required></label>
 ${field('sellerGoal','Meta (R$)',units(seller?.goal),'0.01')}
 ${field('sellerSold','Vendido (R$)',units(seller?.sold),'0.01')}
 <button type="button" class="admin-secondary" data-remove-seller>Remover</button></div>`;

function entryForm(res,root,period,record){
 const data=record?.data||{};
 return res.locals.form(root,`<input type="hidden" name="period" value="${period}">
 <input type="hidden" name="version" value="${record?.version||0}">
 <div class="sales-metrics">${metrics.map(([key,label])=>field(key,label,data[key])).join('')}
 ${field('sold','Valor vendido (R$)',units(data.sold),'0.01')}
 ${field('goal','Meta de vendas (R$)',units(data.goal),'0.01')}</div>
 <details${data.sellers?.length?' open':''}><summary>Acompanhar metas por vendedor</summary>
 <p>Cadastre os vendedores que deseja acompanhar.</p>
 <div data-sales-sellers>${(data.sellers||[]).map(sellerRow).join('')}</div>
 <template data-seller-template>${sellerRow()}</template>
 <button type="button" class="admin-secondary" data-add-seller>Adicionar vendedor</button>
 <label class="check"><input type="checkbox" name="sumGoals" value="1"> Somar as metas dos vendedores</label></details>
 <label>Observação (opcional)<textarea name="note" maxlength="1000" rows="3">${esc(data.note)}</textarea></label>
 ${button('Salvar dados')}`,'panel sales-entry');
}

function executivePlan(data,days){
 const sellersTotal=data.sellers.reduce((sum,seller)=>sum+seller.sold,0);
 const difference=data.sellers.length?Math.abs(sellersTotal-data.sold):0;
 const decision=difference?{
  title:'Validar o total vendido',
  detail:`Equipe: ${money(data.sold)} · Vendedores: ${money(sellersTotal)}`,
  note:`Diferença a conciliar: ${money(difference)}`
 }:!data.goal?{title:'Definir a meta de vendas',detail:'Acorde a meta do período com a equipe.'}
 :data.sold>=data.goal?{title:'Manter o ritmo comercial',detail:'Revise o que funcionou e prepare o próximo período.'}
 :!days?{title:'Revisar o fechamento do mês',detail:'Identifique as causas do desvio e as oportunidades que seguem abertas.'}
 :{title:'Priorizar negociações com chance de fechar',detail:'Revise o valor e o próximo passo das propostas em aberto.'};
 const first=['Hoje','Gestor',difference?'Conciliar os totais de vendas':decision.title];
 const next=['Próximo dia útil','Vendedores',!days?'Replanejar as oportunidades em aberto':data.proposals?'Retomar propostas prioritárias':'Qualificar oportunidades e preparar propostas'];
 const follow=['Diariamente','Gestor e equipe',!days?'Acompanhar as ações do novo período':'Atualizar vendas e revisar o avanço da meta'];
 return {decision,actions:[first,next,follow],provisional:Boolean(difference)};
}

function dashboard(data,period,company,brand,isTest){
 const days=workdaysLeft(period,today());
 const pending=gap(data.goal,data.sold);
 const percent=data.goal?Math.round(data.sold/data.goal*100):0;
 const conversion=data.proposals?(data.sales/data.proposals*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%':'—';
 const status=!data.goal?'Meta não definida':!pending?'Meta atingida':!days?'Meta encerrada':percent+'% da meta';
 const remainingLabel=pending&&!days?'Faltaram':'Faltam';
 const sellerData=data.sellers.map(seller=>[seller.name,money(seller.goal),money(seller.sold),money(gap(seller.goal,seller.sold)),pace(gap(seller.goal,seller.sold),days)]);
 const plan=executivePlan(data,days);
 const report={
  company,isTest,plan,period:periodLabel(period),color:effectiveColor(brand.color),logo:brand.logo||'',
  percent,status,sold:money(data.sold),goal:money(data.goal),pending:money(pending),remainingLabel,days,daily:pace(pending,days),
  metrics:[...metrics.map(([key,label])=>[label,String(data[key])]),['Conversão',conversion]],sellers:sellerData
 };
 return `<section class="panel sales-goal" aria-label="Meta da equipe">
 <div class="sales-executive-hero"><div><h2>${status}</h2>
 <progress aria-label="Progresso da meta" max="100" value="${Math.min(100,percent)}"></progress>
 <p>${report.sold} vendidos de ${report.goal}</p></div>
 <div class="sales-executive-pace"><div><strong>${report.pending}</strong>${remainingLabel} para atingir a meta</div>
 <div><strong>${report.daily}</strong>Ritmo por dia útil · ${days} dias úteis restantes</div></div></div>
 ${plan.provisional?'<p class="sales-provisional">Saldo e ritmo diário provisórios até a conciliação.</p>':''}</section>
 <div class="panel sales-metrics">${report.metrics.map(([label,value])=>`<div><strong>${value}</strong>${label}</div>`).join('')}</div>
 <div class="sales-executive-plan">
 <section class="panel"><h2>Decisão da diretoria</h2><h3>${plan.decision.title}</h3><p>${plan.decision.detail}</p>
 ${plan.decision.note?`<p><strong>${plan.decision.note}</strong></p>`:''}</section>
 <section class="panel"><h2>Plano de ação</h2><ol>${plan.actions.map(([when,owner,action])=>`<li><strong>${when}</strong> · ${owner}<br>${action}</li>`).join('')}</ol></section></div>
 ${sellerData.length?`<section class="panel"><h2>Metas por vendedor</h2><div class="admin-table"><table>
 <thead><tr>${['Vendedor','Meta','Vendido','Falta','Por dia útil'].map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead>
 <tbody>${sellerData.map(([name,...values])=>`<tr><th scope="row">${esc(name)}</th>${values.map(value=>`<td>${value}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`:''}
 ${data.note?`<p class="panel"><strong>Observação</strong><br>${esc(data.note)}</p>`:''}
 <div hidden data-sales-report="${esc(JSON.stringify(report))}"></div>`;
}

const cappedInteger=value=>typeof value==='string'&&/^\d{1,9}$/.test(value)?Number(value):null;
function cents(value){
 if(typeof value!=='string'||!/^\d{1,9}(?:[.,]\d{1,2})?$/.test(value))return null;
 const [whole,fraction='']=value.split(/[.,]/);
 return Number(whole)*100+Number(fraction.padEnd(2,'0'));
}
const collection=value=>Array.isArray(value)?value:value===undefined?[]:[value];

export function salesDashboardRoutes(client,admin){
 for(const [router,path,isAdmin,isTest] of [[client,route,false,false],[admin,route,true,false],[admin,route+'/teste',true,true]]){
  const recordKind=isTest?'salesDashboardTest':kind;
  router.get(path,(req,res)=>{
   const root=req.root+path;
   const current=today().slice(0,7);
   const period=periodValid(req.query.periodo)?req.query.periodo:current;
   const record=read(req.project.id,recordKind,period);
   const brand=read(req.project.id,'salesBrand')?.data||{};
   const canEdit=isTest||(!isAdmin&&!req.clientPreview);
   const editing=canEdit&&req.query.editar==='1';
   const testRoot=req.clientPreview?req.clientPreview.back+route:root;
   const history=record?all('SELECT at,data FROM history WHERE project=? AND kind=? AND key=? ORDER BY id DESC',req.project.id,recordKind,period):[];
   const actions=`<form method="get" action="${esc(root)}" class="sales-period"><label>Período<input name="periodo" type="month" min="2000-01" max="2099-12" value="${period}" required></label>${button('Ver período')}</form>
   ${record?`<details class="sales-download"><summary class="admin-secondary">Baixar imagem</summary><button type="button" data-sales-download="team">Resumo da equipe</button>
    ${record.data.sellers.length?'<button type="button" data-sales-download="sellers">Incluir metas por vendedor</button>':''}<p role="status" data-sales-download-status></p></details>`:''}
   ${canEdit?`<a class="button" href="${esc(periodUrl(root,period))}&amp;editar=1#enviar">Enviar dados</a>`:''}
   ${(isAdmin&&!isTest||req.clientPreview)?`<a class="button" data-dashboard-test href="${esc(periodUrl(testRoot+'/teste',period))}&amp;editar=1#enviar">Testar dashboard</a>`:''}`;
   const branding=isAdmin&&!isTest?`<details class="panel"><summary>Identidade visual da empresa</summary>${res.locals.form(root+'/marca',`
    ${brand.logo?`<p><img class="sales-brand-preview" src="${esc(brand.logo)}" alt="Logo cadastrado"></p>`:''}
    <label>Logo da empresa (PNG ou JPEG)<input type="file" data-sales-logo accept="image/png,image/jpeg"></label>
    <input type="hidden" name="logo"><p role="status" data-sales-logo-status></p>
    <label>Cor da empresa<input type="color" name="color" value="${effectiveColor(brand.color)}"></label>
    ${brand.logo?'<label class="check"><input type="checkbox" name="remove" value="1"> Remover logo cadastrado</label>':''}
    ${button('Salvar identidade visual')}`,'sales-brand-form')}</details>`:'';
   const content=`<div class="sales-dashboard">
    <a class="admin-back" href="${esc(isTest?periodUrl(req.root+route,period):req.root)}">← ${isTest?'Voltar ao Dashboard':isAdmin?'Voltar à ficha da empresa':'Voltar à Visão geral'}</a>
    <header class="admin-heading sales-heading"><div><h1>Dashboard comercial</h1><p>${esc(req.project.name)} · ${periodLabel(period)}</p></div><div class="client-actions">${actions}</div></header>
    ${isTest?'<p class="panel" role="status"><strong>Modo de teste</strong> · Os dados preenchidos aqui ficam separados dos envios do cliente.</p>':''}
    ${editing?`<section id="enviar"><h2>Enviar dados</h2>${entryForm(res,root,period,record)}</section>`:''}
    ${record?dashboard(record.data,period,req.project.name,brand,isTest):'<p class="panel">Nenhum dado comercial enviado neste período.</p>'}
    ${history.length?`<details class="panel"><summary>Ver histórico de envios</summary><ul>${history.map(({at,data})=>`<li>${new Date(at.replace(' ','T')+'Z').toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})} · ${money(JSON.parse(data).sold)} vendidos</li>`).join('')}</ul></details>`:''}
    ${branding}</div><script src="/sales-dashboard.js?v=2" defer></script>`;
   res.locals.page('Dashboard comercial',isAdmin?companyPage(req,route,content):`<section class="admin-content"><div class="wrap">${content}</div></section>`);
  });
  if(!isAdmin||isTest)router.post(path,(req,res)=>{
   const root=req.root+path;
   const {period,version,note}=req.body;
   if(!periodValid(period))return res.locals.go(root,'Escolha um período válido.');
   const url=periodUrl(root,period);
   const data=Object.fromEntries(metrics.map(([key])=>[key,cappedInteger(req.body[key])]));
   data.sold=cents(req.body.sold);
   data.goal=cents(req.body.goal);
   data.note=typeof note==='string'?note.trim().slice(0,1000):'';
   const names=collection(req.body.seller);
   const goals=collection(req.body.sellerGoal);
   const sales=collection(req.body.sellerSold);
   if(names.length!==goals.length||names.length!==sales.length||names.length>40)return res.locals.go(url+'&editar=1','Confira os dados dos vendedores.');
   data.sellers=names.map((name,index)=>({name:typeof name==='string'?name.trim():'',goal:cents(goals[index]),sold:cents(sales[index])}));
   if(data.sellers.some(item=>!item.name||item.name.length>100||item.goal===null||item.sold===null))return res.locals.go(url+'&editar=1','Preencha nome, meta e valor vendido de cada vendedor.');
   if(req.body.sumGoals==='1'&&data.sellers.length)data.goal=data.sellers.reduce((total,seller)=>total+seller.goal,0);
   if(Object.values(data).some(value=>value===null))return res.locals.go(url+'&editar=1','Preencha os indicadores com números válidos.');
   const stored=tx(()=>{
    if(String(read(req.project.id,recordKind,period)?.version||0)!==version)return false;
    save(req.project.id,recordKind,period,data,req.user.email);
    return true;
   });
   res.locals.go(stored?url:url+'&editar=1',stored?'Dados comerciais salvos.':'Outro envio atualizou este período. Confira os números antes de salvar.');
  });
 }
 admin.post(route+'/marca',(req,res)=>{
  const url=req.root+route;
  const {logo,color,remove}=req.body;
  if(!/^#[0-9a-f]{6}$/i.test(typeof color==='string'?color:''))return res.locals.go(url,'Escolha uma cor válida.');
  const previous=read(req.project.id,'salesBrand')?.data||{};
  const match=typeof logo==='string'&&logo.length<=27000&&/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(logo);
  if(logo){
   const bytes=match&&Buffer.from(match[2],'base64');
   const prefix=match?.[1]==='png'?'89504e470d0a1a0a':'ffd8ff';
   if(!bytes||!bytes.toString('hex',0,8).startsWith(prefix))return res.locals.go(url,'Use um logo PNG ou JPEG válido.');
  }
  tx(()=>save(req.project.id,'salesBrand','main',{color,logo:logo|| (remove==='1'?'':previous.logo||'')},req.user.email));
  res.locals.go(url,'Identidade visual salva.');
 });
}
