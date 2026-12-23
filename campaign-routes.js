import {all,run} from './db.js';
import {esc,input,button} from './view.js';
import {brand} from './marketing.js';
import {crmEnabled} from './crm-enabled.js';
import {kanbanUrl} from './crm-lead-data.js';
import {captureEnabled,landing,capture,createCampaign,journey,totals,mark,milestones} from './campaigns.js';

export const campaignPath='/admin/agentes/marketing/comercial';
const query=([workspace,company])=>'?'+new URLSearchParams({workspace,company});
const url=s=>campaignPath+query(s);
export const campaignLink=s=>crmEnabled?`<a class="admin-action" href="${esc(url(s))}">Campanhas e Inside Sales</a>`:'';
const money=n=>n==null?'Indisponível':(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
function summary(rows){
 const t=totals(rows);
 const entries=[['Leads',t.leads],['MQL',t.mql],['SQL',t.sql],['Atendimento',t.attended],['Proposta',t.proposal],
 ['Negociação',t.negotiation],['Vendas',t.won],['Pós-venda',t.aftercare],['Perdas',t.lost],
 ['Primeiro contato atrasado',t.late],['Follow-up ou proposta em atraso',t.follow],
 ['Conversão',t.leads?(t.won/t.leads).toLocaleString('pt-BR',{style:'percent',maximumFractionDigits:2}):'—'],['Valor ganho',money(t.value)]];
 return `<dl class="perf-data">${entries.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
}
export const crmSummary=s=>crmEnabled?`<h2>CRM · campanhas desde a criação</h2>${campaignLink(s)}
 <p>Primeira captação por e-mail e empresa. Etapas observadas podem ser puladas. Valor ganho no CRM, sem confirmação de recebimento. Não somar aos dados declarados.</p>${summary(journey(s))}`:'';
export function publicCampaigns(app,throttle){
 if(!crmEnabled)return;
 const path='/campanha/:id';
 app.all(path,(_req,res,next)=>{res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});next();});
 app.get(path,(req,res)=>{
  const page=landing(req.params.id);
  if(!page)return res.sendStatus(404);
  const {row,data:d}=page;
  res.send(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
   <title>${esc(d.brand)}</title><link rel="stylesheet" href="/campaign.css"></head><body><main>
   <strong>${esc(d.brand)}</strong><h1>${esc(d.attention)}</h1><p>${esc(d.interest)}</p><p>${esc(d.desire)}</p>
   <h2>${esc(d.action)}</h2>${res.locals.form('/campanha/'+row.id,input('name','Nome')+input('email','E-mail','','email')+
    input('company','Empresa (opcional)','','text',false)+input('phone','Telefone (opcional)','','tel',false)+
    `<input hidden name="website" autocomplete="off"><label><input type="checkbox" name="consent" value="yes" required> Solicito contato de ${esc(d.brand)} e li a <a href="${esc(row.privacy)}">política de privacidade</a>.</label>`+button('Solicitar contato'))}
   </main></body></html>`);
 });
 app.post(path,throttle(8),(req,res)=>{
  if(!landing(req.params.id))return res.sendStatus(404);
  if(!capture(req.params.id,req.body))return res.status(400).send('Confira os dados e a autorização de contato.');
  res.send('Solicitação recebida. Obrigado!');
 });
}
const hidden=(name,v)=>`<input type="hidden" name="${name}" value="${esc(v)}">`;
function detail(r,form){
 const next=r.won?(r.aftercare?null:'aftercare'):r.lost?null:!r.mql?'mql':!r.sql?'sql':null;
 const href=kanbanUrl({workspace:r.workspace_id,pipeline:r.pipeline_id,lead:r.lead_id});
 return `<details><summary>${esc(r.stage_name)} · ${esc(r.lead_id.slice(0,8))} ${r.won?money(r.final_cents):''}</summary>
 <a href="${esc(href)}">Abrir lead no Kanban</a>
 <p>${esc([r.mql&&'MQL',r.sql&&'SQL',r.attended&&'Contato',r.proposal&&'Proposta',r.negotiation&&'Negociação',
 r.lost&&r.loss_reason,r.aftercare&&'Pós-venda',...Object.values(r.alerts)].filter(Boolean).join(' · '))}</p>
 ${next?form('mark',hidden('lead',r.lead_id)+hidden('key',next)+input('note','Evidência (até 100 caracteres)')+button(milestones[next])):''}</details>`;
}
function review(rows){
 if(!rows.length)return 'Nenhum lead atribuído. Verifique a distribuição do link e o formulário.';
 const t=totals(rows);
 const checks=[
  [rows.filter(r=>r.lost&&!r.mql).length,'perdas sem MQL registrado. Confira a aderência ao perfil ideal e o preenchimento da qualificação'],
  [rows.filter(r=>r.mql&&!r.sql&&!r.won&&!r.lost).length,'MQLs em aberto sem aceite comercial. Revise a passagem para vendas'],
  [t.late,'leads fora do prazo de primeiro contato. Confira o responsável'],
  [t.follow,'pendências de follow-up ou retorno de proposta. Revise os prazos no Kanban'],
  [rows.filter(r=>r.lost&&(r.proposal||r.negotiation)).length,'perdas após proposta ou negociação. Confira os motivos de fechamento'],
  [t.won-t.aftercare,'vendas sem pós-venda registrado. Confirme o acompanhamento']
 ];
 const items=checks.filter(([n])=>n).map(([n,label])=>`<li>${n} · ${label}.</li>`).join('');
 return items?`<h3>Pontos a verificar</h3><ul>${items}</ul>`:'';
}
function card(row,rows,form){
 const href='/campanha/'+row.id+'?'+new URLSearchParams({utm_campaign:row.title,utm_source:row.source,utm_medium:row.medium});
 return `<article><h2>${esc(row.title)}</h2><p>${esc(row.source)} / ${esc(row.medium)} · ${esc(row.pipeline_id)}</p>
 ${row.stopped?'Encerrada':(landing(row.id)?`<a href="${esc(href)}">Abrir ou copiar link de captação</a>`:'Captação indisponível')+
 form('stop',hidden('id',row.id)+button('Encerrar captação'))}
 <p>Investimento informado · ${money(row.spend)} &nbsp; CPL · ${money(rows.length&&row.spend!=null?row.spend/rows.length:null)}</p>
 ${summary(rows)}${review(rows)}${rows.map(r=>detail(r,form)).join('')}</article>`;
}
export function campaignRoutes(app){
 if(!crmEnabled)return;
 app.post(campaignPath,(req,res)=>{
  const {scope:s}=res.locals.marketing,b=req.body;
  let ok=false;
  if(b.operation==='create')ok=createCampaign(s,b);
  if(b.operation==='mark')ok=mark(s,b.lead,b.key,b.note);
  if(b.operation==='stop'&&typeof b.id==='string')ok=run(`UPDATE marketing_campaigns SET stopped=?,stopped_by=?
   WHERE workspace_id=? AND company_id=? AND id=? AND stopped IS NULL`,Date.now(),s[2],s[0],s[1],b.id).changes;
  res.locals.go(url(s),ok?'Registro atualizado.':'Confira os campos, a aprovação e a etapa atual.');
 });
 app.get(campaignPath,(req,res)=>{
  const {scope:s}=res.locals.marketing,[w,c]=s;
  const form=(op,body)=>res.locals.form(url(s),hidden('operation',op)+body,'mk-form');
  const pieces=all(`SELECT id,json_extract(data,'$.attention') AS name FROM studio_pieces x WHERE workspace_id=? AND company_id=?
   AND status='approved' AND version=(SELECT max(version) FROM marketing_profiles WHERE workspace_id=? AND company_id=?)
   AND NOT EXISTS(SELECT 1 FROM studio_pieces y WHERE y.workspace_id=x.workspace_id AND y.company_id=x.company_id AND y.parent=x.id)`,w,c,w,c);
  const pipelines=all('SELECT id,name FROM crm_pipelines WHERE workspace_id=? AND archived_at IS NULL',w);
  const select=(key,label,list)=>`<label>${label}<select name="${key}" required>${list.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select></label>`;
  const rows=journey(s),groups=Map.groupBy(rows,r=>r.campaign);
  const campaigns=all('SELECT * FROM marketing_campaigns WHERE workspace_id=? AND company_id=? ORDER BY created DESC',w,c);
  res.locals.page('Campanhas e Inside Sales',`<section class="admin-content"><div class="wrap agency-center mk">
   <a href="/admin/agentes/marketing${esc(query(s))}">Voltar à agência</a><h1>Campanhas · ${esc(brand(s).name)}</h1>
   <p>${captureEnabled()?'Criar uma campanha disponibiliza a peça por link público quando a captação estiver ativa.':'Captação pública desabilitada no servidor.'} O CRM compartilha leads com gestores deste workspace.</p>
   ${pieces.length&&pipelines.length?`<details><summary>Nova campanha</summary>${form('create',input('title','Campanha')+select('piece','Texto aprovado',pieces)+
    select('pipeline','Funil de destino',pipelines)+input('source','Origem')+input('medium','Meio')+input('privacy','Política de privacidade (HTTPS)','','url')+
    input('spend','Investimento total em R$ (opcional)','','text',false)+button('Criar campanha com link público'))}</details>`:'Aprove uma peça atual e configure um funil no CRM.'}
   <p>Primeiro envio por e-mail e empresa. MQL indica qualificação e SQL indica aceite comercial. Etapas registradas podem se sobrepor. Confira perdas, atrasos e vendas sem pós-venda no Kanban. Valor ganho não comprova recebimento.</p>
   ${campaigns.map(row=>card(row,groups.get(row.id)||[],form)).join('')}</div></section>`,{agencyStyles:true});
 });
}
