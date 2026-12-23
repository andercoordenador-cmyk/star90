import {esc} from './view.js';
import {brand} from './marketing.js';
import {crmEnabled} from './crm-enabled.js';
import {campaignLink} from './campaign-routes.js';
import {performanceLink} from './performance-routes.js';
import {localTime} from './editorial-policy.js';
import {formats} from './ig-posts.js';
import {horizons} from './performance-insights.js';
import {dashboard,periods} from './executive.js';

export const executivePath='/admin/agentes/marketing/executivo';
const query=([workspace,company],filters={})=>'?'+new URLSearchParams({workspace,company,...filters});
export const executiveLink=s=>`<a class="admin-action" href="${esc(executivePath+query(s))}">Dashboard executivo</a>`;
const fmt=(v,style='decimal')=>Number.isFinite(v)?v.toLocaleString('pt-BR',{style,currency:'BRL',maximumFractionDigits:2}):'—';
const cash=v=>v==null?'—':fmt(v/100,'currency');
const pct=v=>fmt(v,'percent');
const metrics=[['Investimento','spend',cash],['Leads','leads',fmt],['Vendas','won',fmt],
 ['Valor ganho','value',cash],['Conversão','conversion',pct],['Custo por lead','cpl',cash]];
function table(labels,rows){
 return `<div class="exec-scroll" tabindex="0"><table><thead><tr>${labels.map(l=>`<th scope="col">${esc(l)}</th>`).join('')}</tr></thead>
 <tbody>${rows.map(row=>`<tr>${row.map(v=>`<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function sales({stats:t,previous:p,cards,start,prior,now},date){
 if(!crmEnabled)return '<p>CRM desativado. Indicadores comerciais automáticos indisponíveis.</p>';
 const value=(row,k,f)=>row.count?f(row[k]):'—';
 return `<h2>Resultado comercial</h2>
 <p>${t.count} campanhas iniciadas entre ${date(start)} e ${date(now)}. Período anterior · ${p.count} entre ${date(prior)} e o início do período atual.</p>
 <dl class="perf-data">${metrics.map(([label,k,f])=>`<div><dt>${label}</dt><dd>${value(t,k,f)}<br><small>Anterior · ${value(p,k,f)}</small></dd></div>`).join('')}</dl>
 <p>Resultados acumulados até agora por data de criação da campanha. As campanhas antigas tiveram mais tempo para converter. O valor ganho no CRM não comprova recebimento. Traço indica dado ausente ou cálculo indisponível.</p>
 ${t.leads?`<h2>Jornada dos leads</h2>${[['Leads','leads'],['Qualificados','mql'],['Aceitos','sql'],['Atendidos','attended'],['Propostas','proposal'],['Negociações','negotiation'],['Vendas','won'],['Pós-venda','aftercare']].map(([label,key])=>`<label class="exec-bar">${label}<progress max="${t.leads}" value="${t[key]}"></progress>${t[key]}</label>`).join('')}
 <p>${t.lost} perdas registradas. As etapas podem se sobrepor ou ser puladas.</p>`:''}
 <h2>Campanhas</h2>${cards.length?table(['Campanha','Período',...metrics.map(m=>m[0])],
 cards.map(r=>[r.title,r.created>=start?'Atual':'Anterior',...metrics.map(([,k,f])=>f(r[k]))])):'<p>Nenhuma campanha iniciada nos dois períodos.</p>'}`;
}
function render(scope,d,days,hours){
 const date=ms=>localTime(ms,d.zone).replace('T',' · ');
 const choices=(entries,key)=>entries.map(([v,label])=>`<a class="admin-action" ${String(key==='days'?days:hours)===String(v)?'aria-current="true"':''} href="${esc(executivePath+query(scope,{days,hours,[key]:v}))}">${label}</a>`).join('');
 const rows=d.groups.flatMap(g=>g.items.map(i=>[g.account,formats[i.key]??i.key,i.n,pct(i.median),i.n<3?'Amostra pequena':'Descritivo']));
 const a=d.analysis;
 return `<section class="admin-content"><div class="wrap agency-center mk executive">
 <a href="/admin/agentes/marketing${esc(query(scope))}">← Agência de Marketing IA</a>
 <h1>Dashboard executivo · ${esc(brand(scope).name)}</h1>
 <small>${esc(d.zone)} · Atualizado em ${date(d.now)}</small>
 <nav aria-label="Período">${choices(periods.map(n=>[n,n+' dias']),'days')}</nav>
 ${sales(d,date)}
 <h2>Instagram por formato</h2><nav aria-label="Tempo após publicação">${choices(Object.entries(horizons),'hours')}</nav>
 <p>Publicações dos últimos ${days} dias entre as 100 mais recentes. Mediana de interações por alcance na mesma janela após publicar. Compare apenas dentro da mesma conta.</p>
 ${rows.length?table(['Conta','Formato','Peças','Mediana','Leitura'],rows):'<p>Sem medições válidas nesta janela.</p>'}
 <h2>Faturamento atribuído e ROI declarados</h2>
 <p>Último relatório por publicação do período. ROI usa margem antes do marketing e custo total de aquisição. Os relatórios podem se sobrepor e ficam separados do CRM.</p>
 ${d.finance.length?table(['Publicação','Fonte','Até','Faturamento','ROI'],d.finance.map(r=>[r.title,r.source,r.cutoff,fmt(r.revenue,'currency'),pct(r.roi)])):'<p>Sem relatório financeiro para essas publicações.</p>'}
 <h2>Plano de ação automático</h2>
 ${d.stats.won?`<p>${d.stats.won} vendas atribuídas. Revise as campanhas com ganhos para identificar abordagens que merecem novos testes.</p>`:''}
 <ol>${d.actions.map(s=>`<li>${esc(s)}</li>`).join('')}</ol>
 <h2>Recomendação da IA</h2>
 ${a?`<article><small>Última análise da empresa gerada no período · ${date(a.created)} · filtros originais do PDCA</small>
 <p>${esc(a.data.hypothesis)}</p><p>Teste sugerido · ${esc(a.data.test)}</p><p>Limitação · ${esc(a.data.limitation)}</p></article>`:
 '<p>Sem análise de IA neste período. Solicite uma comparação em Performance e PDCA quando houver dados suficientes.</p>'}
 <nav>${campaignLink(scope)}${performanceLink(scope)}</nav></div></section>`;
}
export function executiveRoutes(app){
 app.get(executivePath,(req,res)=>{
  const {scope}=res.locals.marketing,{days='30',hours='24'}=req.query;
  if(typeof days!=='string'||typeof hours!=='string')return res.sendStatus(400);
  const d=dashboard(scope,Number(days),hours);
  if(!d)return res.sendStatus(400);
  res.set('Cache-Control','private, no-store');
  res.locals.page('Dashboard executivo',render(scope,d,Number(days),hours),{agencyStyles:true});
 });
}
