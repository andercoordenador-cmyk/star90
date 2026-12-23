import {executiveLink,executivePath,executiveRoutes} from "./executive-routes.js";
import {campaignLink,campaignRoutes,campaignPath} from "./campaign-routes.js";
import {performancePath,performanceLink,performanceRoutes} from './performance-routes.js';
import {calendarLink,calendarPath,editorialRoutes} from './editorial-routes.js';
import {igPath} from './ig-account.js';
import {igRoutes,instagramLink} from './ig-routes.js';
import {studioRoutes,studioLink} from './studio-routes.js';
import {getSettings,scan,configure} from './radar.js';
import {radarView} from './radar-view.js';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {all} from './db.js';
import {agencyConfigured} from './agency-engine.js';
import {esc,button,input,area} from './view.js';
import {grants} from './marketing-access.js';
import {paused} from './editorial-policy.js';
import {config as instagramConfig} from './ig-account.js';
import {brand,latest,save,generate,decide,roles,fields,parts,specialists,profileSchema} from './marketing.js';

const path='/admin/agentes/marketing';
const url=([workspace,company])=>path+'?'+new URLSearchParams({workspace,company});
const labels={review:'Aguardando aprovação',approved:'Aprovada',rejected:'Reprovada',blocked:'Bloqueada na revisão',running:'Em produção',error:'Falha na geração'};
function card(row,version,form,scope){
 const data=JSON.parse(row.result);
 const usage=JSON.parse(row.usage||'{}');
 const count=usage?.calls?.length;
 const pending=row.status==='review'&&row.version===version;
 return `<article><small>${labels[row.status]} · v${row.version} · ${new Date(row.created).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})} BRT</small>
 ${Number.isInteger(count)?`<p>Groq · ${count} de 4 respostas recebidas${usage.failure?' · Etapa '+esc(usage.stage)+' · '+esc(usage.failure):''}</p>`:''}
 <h3>${esc(row.objective)}</h3>
 ${data?`<p>${roles[data.plan.agent][0]} · ${esc(data.plan.journey)}</p><p>${esc(data.plan.brief)}</p>
 ${Object.entries(parts).map(([key,label])=>`<p><strong>${label}</strong><br>${esc(data.draft[key])}</p>`).join('')}
 <p>Qualidade · ${esc(data.qa.feedback)}</p><p>CMO · ${esc(data.review.feedback)}</p>`:''}
 ${row.status==="approved"&&row.version===version?studioLink(scope,row.id):""}
 ${pending?form(`<input type="hidden" name="id" value="${esc(row.id)}">${input('note','Justificativa')}<button class="button" name="action" value="approved">Aprovar texto</button> <button class="button" name="action" value="rejected">Reprovar</button>`):
 row.status==='review'?'Briefing atualizado. Gere uma nova versão.':row.note?`${esc(row.reviewer)} · ${esc(row.note)}`:''}</article>`;
}
export function marketingRoutes(app){
 app.all([path,executivePath,campaignPath,performancePath,igPath,calendarPath,path+'/estudio'],(req,res,next)=>{
  const email=req.user.email;
  const choices=grants(email).map(g=>[g.workspace,g.company,email]).filter(s=>brand(s));
  if(!choices.length)return res.sendStatus(404);
  const scope=req.method==='GET'&&req.query.company===undefined?choices[0]:[req.crmWorkspace.id,req.query.company,email];
  if(!brand(scope)||req.query.workspace!==scope[0]) {
   if(req.method==='GET'&&req.query.company===undefined)return res.redirect(url(scope));
   return res.sendStatus(404);
  }
  res.locals.marketing={scope,choices};
  next();
 });
 performanceRoutes(app);
 campaignRoutes(app);
 executiveRoutes(app);
 editorialRoutes(app);
 igRoutes(app);
 studioRoutes(app,path+'/estudio');
 app.get(path,(req,res)=>{
  const {scope,choices}=res.locals.marketing;
  const company=brand(scope),row=latest(scope),version=row?.version??0;
  const seed=JSON.parse(company.profile||'{}');
  const profile=row?JSON.parse(row.data):{segment:company.segment,offerings:seed.offerings,pains:seed.pains,goals:seed.goals,team:specialists};
  const form=body=>res.locals.form(url(scope),`<input type="hidden" name="version" value="${version}">${body}`,'mk-form');
  const radar=radarView(scope,version,form,url(scope),req.query.idea);
  const history=all('SELECT * FROM marketing_drafts WHERE workspace_id=? AND company_id=? ORDER BY created DESC LIMIT 30',scope[0],scope[1]);
  const team=Object.entries(roles).map(([key,[name,goal,tool,kpi]])=>`<article><label>${specialists.includes(key)?`<input type="checkbox" name="team" value="${key}" ${profile.team.includes(key)?'checked':''}>`:'Fixo · '}${name}</label><p>${goal}</p><small>${tool} · ${kpi}</small></article>`).join('');
  const briefing=Object.entries(fields).map(([key,label])=>key==='memory'?area(key,label,profile[key],false):input(key,label,profile[key],'text',['offerings','audience','goals'].includes(key))).join('');
  res.locals.page('Agência de Marketing IA',`<section class="admin-content"><div class="wrap agency-center mk">
  <small>AGÊNCIA DE MARKETING IA · MODO MANUAL</small><h1>${esc(company.name)}</h1>
  ${choices.length>1?`<nav>${choices.map(s=>`<a href="${esc(url(s))}">${esc(brand(s).name)} · ${esc(s[0])}</a>`).join('')}</nav>`:''}
  ${process.env.PILOT_ONLY==='1'?'<p>Marketing interno · Anderson Magalhães</p><p>Do diagnóstico comercial à venda, acompanhe as oportunidades do STAR 90 no <a href="/admin/crm/kanban?workspace=am-consultoria">funil do CRM</a>.</p><p>'+(process.env.REQUIRE_TURSO?'Turso · Armazenamento persistente':'Banco temporário · Alterações são perdidas ao reiniciar')+'</p><p>Groq · '+(agencyConfigured()?'Chave configurada':'Sem chave')+' · Instagram · '+(instagramConfig()?'OAuth configurado':'Configuração pendente')+' · Publicação automática bloqueada</p>':''}
  <p>${version?'Briefing v'+version:'Salve o briefing para começar.'} · A aprovação é interna. Nenhuma peça será publicada.</p>
  <details ${version?'':'open'}><summary>Estratégia e equipe de agentes</summary>
  ${form(`<div class="mk-grid">${briefing}</div><h2>Equipe de agentes IA</h2><p>Escolha os especialistas disponíveis para o CMO. Cada geração usa um especialista.</p><div class="mk-grid">${team}</div><button name="action" value="save" class="button">Salvar nova versão</button>`)}</details>
  <nav class="agency-tools" aria-label="Ferramentas da agência">
  ${version?studioLink(scope):''}
  ${instagramLink(scope)}
  ${calendarLink(scope)}
  ${executiveLink(scope)}
  ${performanceLink(scope)}
  ${campaignLink(scope)}
  </nav>
  ${radar.html}
  <div id="criar"></div>
  ${version&&agencyConfigured()?form(`<input type="hidden" name="id" value="${randomUUID()}">${area('objective','Qual é o objetivo da peça?',radar.objective)}<p>Ao gerar, você envia à Groq o briefing, a memória, o objetivo, até cinco conclusões PDCA autorizadas e as cinco últimas decisões. Use apenas informações autorizadas.</p><button name="action" value="generate" class="button">Gerar peça AIDA</button>`):!agencyConfigured()?'<p>Geração indisponível. Configure a chave da Groq no servidor.</p>':''}
  <h2>Revisão e histórico</h2>${history.map(r=>card(r,version,form,scope)).join('')||'<p>Nenhuma criação registrada.</p>'}
  </div></section>`,{agencyStyles:true});
 });
 app.post(path,async(req,res)=>{
  const {scope}=res.locals.marketing;
  const b=req.body;
  const version=Number(b.version);
  if(!Number.isSafeInteger(version)||version<0)return res.sendStatus(422);
  let code=409;
  if(b.action==='scanRadar'&&process.env.PILOT_ONLY==='1'){
   if(paused(scope)||version!==latest(scope)?.version)return res.sendStatus(409);
   if(!getSettings(scope))configure(scope,{query:'gestão comercial vendas liderança negócios empresas clientes',sources:['trends','news']});
   const result=await scan(scope);
   return res.locals.go(url(scope)+'#radar',result?'Consulte o resultado da coleta.':'Confira a pausa ou a coleta já registrada hoje.');
  }
  if(['saveRadar','pauseRadar'].includes(b.action)){
   if(!configure(scope,b))return res.status(422).send('Verifique o briefing, os termos e as fontes disponíveis.');
   return res.locals.go(url(scope)+'#radar','Configuração do radar atualizada.');
  }
  if(b.action==='save'){
   const profile=profileSchema.safeParse({...b,team:Array.isArray(b.team)?b.team:[b.team]});
   if(!profile.success)return res.status(422).send('Preencha oferta, público e metas e selecione pelo menos um especialista.');
   if(save(scope,version,profile.data))code=200;
  }else{
   if(!z.uuid().safeParse(b.id).success)return res.sendStatus(422);
   if(b.action==='generate'){
    const goal=z.string().trim().min(1).max(2000).safeParse(b.objective);
    if(!goal.success)return res.sendStatus(422);
    code=await generate(scope,version,b.id,goal.data,()=>!paused(scope));
   }else if(typeof b.note==='string'&&decide(scope,b.id,b.action,b.note))code=200;
  }
  if(code===200)return res.locals.go(url(scope),'Registro salvo.');
  res.status(code).send(code===429?'Limite de dez gerações por workspace em 24 horas.':code===502?'Falha na geração. Confira o histórico.':'Registro indisponível ou alterado. Recarregue a página.');
 });
}
