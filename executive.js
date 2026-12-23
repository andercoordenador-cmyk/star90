import {all} from './db.js';
import {brand} from './marketing.js';
import {crmEnabled} from './crm-enabled.js';
import {journey,totals} from './campaigns.js';
import {day,zoneOf} from './editorial-policy.js';
import {commercial,compare,history,publications,windows} from './performance-model.js';
import {horizons} from './performance-insights.js';

export const periods=[7,30,90];
function cohort(list,byCampaign){
 const rows=list.flatMap(c=>byCampaign.get(c.id)??[]);
 const stats=totals(rows);
 const spend=list.length&&list.every(c=>c.spend!=null)?list.reduce((sum,c)=>sum+c.spend,0):null;
 return {...stats,spend,conversion:stats.leads?stats.won/stats.leads:null,
  cpl:stats.leads&&spend!=null?spend/stats.leads:null,count:list.length};
}
function plan(t,posts,groups){
 const tasks=[];
 if(crmEnabled){
  if(t.late)tasks.push(`Hoje · Comercial — priorizar ${t.late} primeiros contatos atrasados e registrar o atendimento.`);
  if(t.follow)tasks.push(`Hoje · Vendas — revisar ${t.follow} retornos pendentes e definir a próxima ação.`);
  if(t.won>t.aftercare)tasks.push(`Em 24 h · Sucesso do cliente — conferir o pós-venda de ${t.won-t.aftercare} vendas.`);
  if(!t.count)tasks.push('Planejamento · Definir uma campanha com link rastreável e objetivo de conversão.');
  else if(!t.leads)tasks.push('Hoje · Marketing — testar o formulário e conferir a distribuição do link antes de avaliar a oferta.');
  if(t.count&&t.spend==null)tasks.push('Financeiro · Validar os gastos ausentes antes de avaliar o custo por lead.');
  if(t.lost)tasks.push('Nesta semana · Vendas — revisar os motivos de perda e separar objeções de problemas de qualificação.');
 }
 if(!posts.length)tasks.push('Conteúdo · Revisar o calendário e confirmar se há publicações vinculadas.');
 else if(!groups.some(g=>g.items.filter(i=>i.n>=3).length>=2))tasks.push('Performance · Aguardar amostras comparáveis de dois formatos da mesma conta antes de priorizar um deles.');
 else tasks.push('Performance · Planejar um teste controlado de formato, mantendo oferta e público constantes.');
 return tasks;
}
export function dashboard(scope,days=30,hours='24',now=Date.now()){
 if(!brand(scope)||!periods.includes(days)||!Object.hasOwn(horizons,hours))return;
 const zone=zoneOf(scope),start=now-days*day,prior=start-days*day;
 const campaigns=crmEnabled?all(`SELECT id,title,created,spend FROM marketing_campaigns
  WHERE workspace_id=? AND company_id=? AND created>=? AND created<=? ORDER BY created DESC`,...scope.slice(0,2),prior,now):[];
 const byCampaign=Map.groupBy(campaigns.length?journey(scope):[],r=>r.campaign);
 const current=campaigns.filter(c=>c.created>=start);
 const stats=cohort(current,byCampaign),previous=cohort(campaigns.filter(c=>c.created<start),byCampaign);
 const cards=campaigns.map(c=>({...c,...cohort([c],byCampaign)}));
 const posts=publications(scope).filter(p=>p.published>=start&&p.published<=now);
 const readings=windows(scope),events=history(scope);
 const groups=Array.from(Map.groupBy(posts,p=>p.account),([account,list])=>({
  account,items:compare(list,readings,hours,'format',zone)
 }));
 const latest=new Map();
 for(const e of events)if(e.kind==='finance'&&!latest.has(e.data.post))latest.set(e.data.post,e.data);
 const finance=posts.filter(p=>latest.has(p.id)).map(p=>{
  const d=latest.get(p.id);
  return {title:p.title,cutoff:d.cutoff,source:d.source,revenue:d.revenue,roi:commercial(d).roi};
 });
 const analysis=events.find(e=>e.kind==='analysis'&&e.created>=start&&e.created<=now);
 return {zone,now,start,prior,stats,previous,cards,groups,finance,analysis,actions:plan(stats,posts,groups)};
}
