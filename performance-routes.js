import {crmSummary} from "./campaign-routes.js";
import {agencyConfigured} from './agency-engine.js';
import {esc,button,input} from './view.js';
import {brand} from './marketing.js';
import {zoneOf,localTime,paused} from './editorial-policy.js';
import {accountFor,insightScope} from './ig-account.js';
import {formats} from './ig-posts.js';
import {settings,configured,enableInsights,horizons,metricNames,labels} from './performance-insights.js';
import {reviewGroups,history,windows,publications,compare,submit,dimensions,commercial,financialFields} from './performance-model.js';

export const performancePath='/admin/agentes/marketing/performance';
const url=([workspace,company],params={})=>performancePath+'?'+new URLSearchParams({workspace,company,...params});
export const performanceLink=scope=>`<a class="admin-action" href="${esc(url(scope))}">Performance e PDCA</a>`;
const hidden=(k,v)=>`<input type="hidden" name="${k}" value="${esc(v)}">`;
const number=v=>Number.isFinite(v)?v.toLocaleString('pt-BR',{maximumFractionDigits:2}):'Indisponível';
const pct=v=>Number.isFinite(v)?number(v*100)+'%':'Indisponível';
const money=v=>Number.isFinite(v)?v.toLocaleString('pt-BR',{currency:'BRL',style:'currency'}):'Indisponível';
const tiles=entries=>`<dl class="perf-data">${entries.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
const states={pending:'Aguardando',fetching:'Em coleta',missed:'Janela perdida',unavailable:'Sem dados',partial:'Parcial',complete:'Coletada'};
const cuts={format:'Formato',hour:'Hora local',cta:'Chamada para ação',campaign:'Tipo de campanha'};
const steps={plan:'Planejar',do:'Executar',check:'Verificar',act:'Agir'};
const next={plan:'do',do:'check',check:'act'};
const shortDate=(stamp,zone)=>localTime(stamp,zone).replace('T',' · ');
const metricList=(p,d)=>tiles(metricNames(p.format).map(k=>[labels[k],number(d[k])]));
const rate=d=>d?.reach>0&&Number.isFinite(d.total_interactions)?d.total_interactions/d.reach:null;

function observations(posts,map,zone){
 return posts.map(p=>{
  const rows=map.get(p.id)||{};
  const live=JSON.parse(p.metrics);
  return `<details><summary>${esc(p.title)} · ${formats[p.format]} · ${shortDate(p.published,zone)}</summary>
   <p>Conta ${esc(p.account)} · Mídia ${esc(p.media)} · ${esc(p.campaign)} · ${esc(p.cta)}</p>
   ${live&&p.measured?`<details><summary>Última leitura · ${shortDate(p.measured,zone)}</summary>${metricList(p,live)}</details>`:''}
   ${Object.entries(horizons).map(([h,name])=>{
    const r=rows[h];
    if(!r)return `<p>${name} · Sem registro</p>`;
    return `<details><summary>${name} · ${states[r.state]} · ${shortDate(r.measured??r.due,zone)}</summary>
    ${r.metrics?metricList(p,r.metrics)+`<p>Interações por alcance · ${pct(rate(r.metrics))}</p>`:'<p>Nenhuma medição válida nesta janela.</p>'}</details>`;
   }).join('')}</details>`;
 }).join('');
}
function financeCard(r,byId){
 const d=r.data,v=commercial(d);
 const issue=d.sql===0&&d.mql>0?'Investigue a passagem de MQL para SQL.':d.buyers===0&&d.sql>0?'Revise o atendimento e o fechamento dos SQL.':d.leads===0&&d.clicks>0?'Revise a oferta, a página e o rastreamento dos leads.':'';
 return `<article><small>Acumulado até ${esc(d.cutoff)} · ${esc(r.actor)}</small><h3>${esc(byId.get(d.post)?.title??d.post)}</h3>
 <p>${esc(d.source)} · ${esc(d.method)}</p>
 ${tiles([['CTR',pct(v.ctr)],['CPC',money(v.cpc)],['CPL',money(v.cpl)],['CAC',money(v.cac)],['Conversão',pct(v.conversion)],['ROI',pct(v.roi)],['ROAS',v.roas===null?'Indisponível':number(v.roas)+'×'],['Receita atribuída',money(d.revenue)]])}
 ${issue?`<p>Hipótese para verificação · ${issue}</p>`:''}
 <details><summary>Dados informados</summary>${tiles(Object.entries(financialFields).map(([k,label])=>[label,number(d[k])]))}</details></article>`;
}
function experiment(r,result,form,zone){
 const d=r.data,x=result?.data,v=x?.analysis;
 return `<article><small>${esc(d.dimension)} · ${esc(d.metric)} · até ${shortDate(d.end,zone)}</small>
 <h3>${esc(d.hypothesis)}</h3><p>A · ${esc(d.a)}<br>B · ${esc(d.b)}</p><p>${esc(d.population)}</p>
 <p>Taxa inicial ${number(d.base)}% · diferença mínima ${number(d.effect)} p.p. · meta de ${number(d.n)} pessoas por grupo</p>
 ${v?`<strong>${esc(v.verdict)}</strong><p>A · ${x.ya}/${x.na} (${pct(v.a)}) · B · ${x.yb}/${x.nb} (${pct(v.b)})</p>
 <p>B menos A · ${number(100*v.diff)} p.p. · intervalo de 95% de ${number(v.low*100)} a ${number(v.high*100)} p.p.</p><p>Fonte · ${esc(x.source)}</p>`:
 Date.now()<d.end?'<p>Em andamento. Registre os totais após o prazo.</p>':form('result',`<div class="mk-grid">
 ${['a','b'].map(k=>input('n'+k,'Pessoas únicas em '+k.toUpperCase(),'','number')+input('y'+k,'Pessoas com conversão em '+k.toUpperCase(),'','number')).join('')}</div>
 ${input('source','Fonte dos totais finais e período observado')}
 <label><input name="randomized" type="checkbox" value="yes"> Confirmei distribuição aleatória 1:1, sem sobreposição, com a mesma oferta de exposição e apenas uma variável alterada.</label>
 <p>O encerramento é definitivo. Conte cada pessoa no máximo uma vez.</p>${button('Registrar resultado final')}`,r.id)}</article>`;
}
function cycle(r,children,form,zone,byId){
 let current=r,body='';
 while(current){
  const d=current.data;
  body+=`<p><strong>${steps[current.kind]}</strong> · ${shortDate(current.created,zone)} · ${esc(current.actor)}<br>${esc(d.summary)}
   ${d.target?' · Meta '+esc(d.target):''}${d.source?' · Evidência '+esc(d.source):''}${d.share?' · Compartilhado com agentes':''}</p>`;
  const child=children.get(current.id),step=next[current.kind];
  if(!child&&step)body+=form(step,input('summary',({do:'Ação realizada e alteração',check:'Resultado observado e limitações',act:'Correção ou prática a manter'})[step])+
   (step==='check'?input('source','Referência da medição ou do teste A/B'):'')+
   (step==='act'?'<label><input name="share" type="checkbox" value="yes"> Autorizar uso desta conclusão nos próximos briefings enviados à Groq. Não inclua dados pessoais.</label>':'')+button('Registrar · '+steps[step]),current.id);
  current=child;
 }
 return `<article><h3>${esc(byId.get(r.data.post)?.title??r.data.post)}</h3>${body}</article>`;
}
function panel(scope,query,make){
 const zone=zoneOf(scope),s=settings(scope),a=accountFor(scope);
 const opt=s?.enabled&&s.account===a?.account;
 const valid=a&&a.expires>Date.now()&&a.scopes.split(',').includes(insightScope);
 const form=(op,body,parent='')=>make(url(scope),hidden('operation',op)+hidden('parent',parent)+body,'mk-form');
 const events=history(scope),children=new Map(events.filter(r=>r.parent).map(r=>[r.parent,r]));
 const allPosts=publications(scope),byId=new Map(allPosts.map(p=>[p.id,p]));
 const accounts=[...new Set(allPosts.map(p=>p.account))];
 const account=accounts.includes(query.account)?query.account:accounts[0];
 const posts=allPosts.filter(p=>p.account===account),map=windows(scope);
 const h=typeof query.hours==='string'&&Object.hasOwn(horizons,query.hours)?query.hours:'24';
 const dim=typeof query.cut==='string'&&Object.hasOwn(cuts,query.cut)?query.cut:'format';
 const groups=compare(posts,map,h,dim,zone);
 const links=(key,options,value)=>`<nav>${Object.entries(options).map(([k,title])=>k===value?`<strong>${esc(title)}</strong>`:
  `<a href="${esc(url(scope,{hours:h,cut:dim,account:account||'',[key]:k}))}">${esc(title)}</a>`).join('')}</nav>`;
 const select=`<label>Publicação<select name="post" required><option value="">Escolha a mídia</option>${posts.map(p=>`<option value="${esc(p.id)}">${esc(p.title)} · ${esc(p.media)}</option>`).join('')}</select></label>`;
 const comparable=groups.filter(g=>g.n>=3);
 const report=events.find(r=>r.kind==='analysis_request'&&r.data.account===account&&r.data.dimension===dim&&r.data.hours===h&&children.has(r.id));
 const analysis=report&&children.get(report.id).data;
 const name=g=>dim==='format'?formats[g.key]:g.key;
 const finance=events.filter(e=>e.kind==='finance'),latest=new Map();
 for(const r of finance)if(!latest.has(r.data.post)||r.data.cutoff>latest.get(r.data.post).data.cutoff)latest.set(r.data.post,r);
 const rates=posts.filter(p=>rate(map.get(p.id)?.[h]?.metrics)!==null);
 return `<section class="admin-content"><div class="wrap agency-center mk">
 <a href="/admin/agentes/marketing?${esc(new URLSearchParams({workspace:scope[0],company:scope[1]}))}">← Agência de Marketing IA</a>
 <small>STAR 90 PERFORMANCE INTELLIGENCE</small><h1>${esc(brand(scope).name)}</h1>
 <p>${esc(zone)} · ${!configured()?'Coleta automática desligada no servidor':paused(scope)?'Coleta pausada':!valid?'Verifique o acesso a Insights no Instagram':opt?'Coleta automática autorizada':'Coleta automática desativada para a marca'}</p>
 <details><summary>Monitoramento do Instagram</summary>
 <p>As leituras são acumuladas desde a publicação. Há duas horas de tolerância em cada janela. Dados perdidos não são reconstruídos. Atualizações manuais não substituem as janelas.</p>
 ${opt?form('off',button('Desativar coleta automática')):valid?form('on',button('Autorizar coletas para @'+a.username)):'<p>Vincule uma conta profissional com acesso às métricas.</p>'}</details>
 <h2>Desempenho orgânico</h2>
 ${links('account',Object.fromEntries(accounts.map(k=>[k,'Conta '+k])),account)}
 ${links('hours',horizons,h)}
 ${tiles([['Publicações',posts.length],['Com engajamento mensurável',rates.length],['Sem taxa calculável',posts.length-rates.length]])}
 ${links('cut',cuts,dim)}
 <p>Mediana das interações divididas pelo alcance estimado de cada publicação. Dados de até 100 publicações recentes, sem somar janelas ou estimar pessoas únicas entre posts.</p>
 ${groups.length?tiles(groups.map(g=>[name(g)+' · '+g.n+' peça(s)',pct(g.median)])):'<p>Sem medições comparáveis nesta janela.</p>'}
 ${comparable.length>1&&comparable[0].median>comparable.at(-1).median?`<p>Hipótese para testar · ${esc(name(comparable[0]))} teve mediana maior que ${esc(name(comparable.at(-1)))}. Controle público e orçamento antes de alterar a estratégia.</p>`:'<p>Sem contraste suficiente para sugerir um teste. Exigimos dois grupos com pelo menos três peças cada e medianas distintas.</p>'}
 ${comparable.length>1&&comparable[0].median>comparable.at(-1).median&&agencyConfigured()&&!paused(scope)?
 make(url(scope,{hours:h,cut:dim,account}),hidden('operation','analyze')+hidden('hours',h)+hidden('dimension',dim)+hidden('account',account)+
 '<label><input type="checkbox" name="consent" value="yes" required> Enviar à Groq a janela e os dois grupos extremos, com rótulos, número de peças e medianas. Os rótulos podem conter chamadas para ação.</label>'+button('Sugerir teste com IA'),'mk-form'):''}
 ${analysis?`<article><small>Hipótese de IA · ${shortDate(report.created,zone)}</small><p>${esc(analysis.hypothesis)}</p>
 <p>Teste sugerido · ${esc(analysis.test)}</p><p>Limitação · ${esc(analysis.limitation)}</p>
 ${tiles(report.data.groups.map(g=>[name(g)+' · '+g.n+' peças',pct(g.median)]))}</article>`:''}
 <details><summary>Medições por publicação</summary>${observations(posts,map,zone)||'<p>Aguardando publicação confirmada com ID de mídia.</p>'}</details>
 ${crmSummary(scope)}
 <h2>Resultados comerciais informados</h2>
 <p>Dados declarados pela equipe, separados das medições da Meta. O resultado mais recente de cada peça substitui o anterior na visualização.</p>
 ${posts.length?`<details><summary>Registrar dados comprovados</summary>${form('finance',select+input('cutoff','Acumulado até','','date')+input('source','Fonte ou relatório')+input('method','Critério de atribuição e período')+
 '<p>Use totais da mesma coorte. Deixe em branco o que não foi medido. Valores monetários em reais, sem separador de milhar.</p><div class="mk-grid">'+Object.entries(financialFields).map(([k,v])=>input(k,v,'','text',false)).join('')+'</div>'+button('Salvar medição'))}</details>`:''}
 ${posts.filter(p=>latest.has(p.id)).map(p=>financeCard(latest.get(p.id),byId)).join('')||'<p>Sem registros para esta conta.</p>'}
 <h2>Testes A/B da empresa</h2>
 <p>Planeje antes da distribuição externa. Escolha um evento binário por pessoa. O cálculo usa poder de 80%, significância bilateral de 5% e alocação 1:1.</p>
 <details><summary>Planejar teste</summary>${form('experiment',`<label>Variável<select name="dimension">${dimensions.map(k=>`<option>${k}</option>`).join('')}</select></label>
 ${input('hypothesis','Hipótese')+input('population','Público, canais e orçamento comparável')+input('metric','Evento de conversão')+input('a','Versão A')+input('b','Versão B')}
 <div class="mk-grid">${input('base','Taxa inicial (%)')+input('effect','Diferença mínima (p.p.)')+input('days','Duração em dias (1 a 180)','','number')}</div>${button('Registrar plano e calcular amostra')}`)}</details>
 ${events.filter(r=>r.kind==='experiment').map(r=>experiment(r,children.get(r.id),form,zone)).join('')}
 <h2>PDCA e memória da empresa</h2>
 ${posts.length?form('plan',select+input('summary','Hipótese ou problema observado')+input('target','Meta e prazo')+button('Iniciar ciclo')):'<p>Selecione uma conta com publicações para iniciar o ciclo.</p>'}
 ${events.filter(r=>r.kind==='plan').map(r=>cycle(r,children,form,zone,byId)).join('')}
 </div></section>`;
}
export function performanceRoutes(app){
 app.get(performancePath,(req,res)=>res.locals.page('Performance e PDCA',panel(res.locals.marketing.scope,req.query,res.locals.form),{agencyStyles:true}));
 app.post(performancePath,async(req,res)=>{
  const {scope}=res.locals.marketing;
  try{
   const op=req.body.operation;
   if(op==='analyze'){
    await reviewGroups(scope,req.body);
    return res.locals.go(url(scope,{hours:req.body.hours,cut:req.body.dimension,account:req.body.account}),'Hipótese registrada para revisão.');
   }
   if(op==='on'||op==='off')enableInsights(scope,op==='on');
   else submit(scope,req.body);
   res.locals.go(url(scope),'Registro salvo.');
  }catch{res.locals.go(url(scope),'Registro não aplicado. Confira os valores, o acesso e a etapa atual.');}
 });
}
