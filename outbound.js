import {randomUUID} from 'node:crypto';
import {rateLimit} from 'express-rate-limit';
import {z} from 'zod';
import {all,get,run,tx} from './db.js';
import {today} from './method.js';
import {button,esc,input} from './view.js';

const path='/admin/prospeccao';
const optOut='/prospeccao/descadastro/';
const field=z.string().trim().min(2).max(100);
const profile=z.object({segment:field,region:field,size:field,role:field});
const manualProspect=z.object({
 name:field,industry:field,site:z.string().trim().max(300).refine(value=>Boolean(safeUrl(value))),
 email:z.string().trim().max(254).email().refine(value=>publicEmail.test(value)),
 source:z.string().trim().max(300).refine(value=>Boolean(safeUrl(value))),
 fact:z.string().trim().min(8).max(300),
 fit:z.string().regex(/^(?:[0-9]|10)$/).transform(Number),
 justification:z.string().trim().min(4).max(300)
});
const configured=()=>Boolean(process.env.BRAVE_SEARCH_API_KEY?.trim()&&process.env.HUNTER_API_KEY?.trim());
const searchLimit=rateLimit({windowMs:15*60_000,limit:6});
const cnpjLimit=rateLimit({windowMs:15*60_000,limit:10});
const optOutLimit=rateLimit({windowMs:15*60_000,limit:15});
const limits=(value,defaultValue)=>{
 if(value===undefined||value==='')return defaultValue;
 const number=Number(value);
 return Number.isSafeInteger(number)&&number>=0?number:defaultValue;
};
const leadLimit=()=>limits(process.env.OUTBOUND_DAILY_LEADS,15);
const approvalLimit=()=>limits(process.env.OUTBOUND_DAILY_SENDS,5);
const normalize=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const companyKey=value=>normalize(value).replace(/\s+(ltda|eireli|me|s a|sa)$/,'');
const includes=(value,needle)=>(' '+normalize(value)+' ').includes(' '+normalize(needle)+' ');
const publicEmail=/^(contato|comercial|vendas|atendimento|info|sales|contact|hello|oi)(?:[._-][a-z]+)?@/i;
const ignoredDomains=/(^|\.)(google\.com|linkedin\.com|facebook\.com|instagram\.com|youtube\.com|wikipedia\.org|gmail\.com|outlook\.com|yahoo\.com|hotmail\.com|icloud\.com|gov\.br)$/i;

function safeUrl(value){
 try{
  const url=new URL(value);
  if(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password)return url;
 }catch{}
 return null;
}
const domainOf=value=>safeUrl(value)?.hostname.replace(/^www\./,'')||'';
const siteBase=()=>safeUrl(process.env.APP_URL||process.env.RENDER_EXTERNAL_URL||'http://localhost:3000')?.origin;

function existingContacts(){
 const domains=new Set();
 const names=new Set(all('SELECT name FROM projects').map(row=>companyKey(row.name)));
 for(const row of all("SELECT json_extract(data,'$.company') AS company,json_extract(data,'$.email') AS email FROM leads")){
  names.add(companyKey(row.company));
  const domain=String(row.email??'').split('@')[1]?.toLowerCase();
  if(domain&&!ignoredDomains.test(domain))domains.add(domain);
 }
 for(const row of all('SELECT domain,company_key FROM outbound_prospects')){
  domains.add(row.domain);
  names.add(row.company_key);
 }
 return {domains,names};
}

async function discover(filters,count,existing){
 const query=new URL('https://api.search.brave.com/res/v1/web/search');
 query.search=new URLSearchParams({q:[filters.segment,filters.region,filters.size].join(' '),count:'20'});
 const results=await fetch(query,{headers:{'X-Subscription-Token':process.env.BRAVE_SEARCH_API_KEY.trim()},signal:AbortSignal.timeout(8_000)});
 if(!results.ok)throw Error('Brave Search');
 const matches=(await results.json()).web?.results||[];
 const domains=new Set();
 const prospects=[];
 const signal=AbortSignal.timeout(20_000);
 for(const match of matches){
  if(prospects.length>=count||domains.size>=8||signal.aborted)break;
  const domain=domainOf(match.url);
  if(!domain||ignoredDomains.test(domain)||existing.domains.has(domain)||domains.has(domain))continue;
  domains.add(domain);
  const lookup=new URL('https://api.hunter.io/v2/domain-search');
  lookup.search=new URLSearchParams({domain,type:'generic',limit:'10',api_key:process.env.HUNTER_API_KEY.trim()});
  let response;
  try{response=await fetch(lookup,{signal:AbortSignal.any([signal,AbortSignal.timeout(5_000)])});}
  catch(error){if(prospects.length)break;throw error;}
  if(!response.ok){if(response.status===404)continue;if(prospects.length)break;throw Error('Hunter');}
  const company=(await response.json()).data;
  const name=company?.organization?.trim().slice(0,160);
  const industry=company?.industry?.trim().slice(0,160);
  const contact=company?.emails?.find(item=>item.type==='generic'&&publicEmail.test(item.value)&&
   /^[^\s@]+@[^\s@]+$/.test(item.value)&&item.value.split('@')[1].toLowerCase()===domain&&
   item.sources?.some(source=>safeUrl(source.uri)));
  if(!name||!contact||existing.names.has(companyKey(name)))continue;
  const evidence=[industry,match.title,match.description].filter(Boolean).join(' ');
  const criteria=[
   ['segmento',4,includes(evidence,filters.segment)],['região',3,includes(evidence,filters.region)],
   ['porte',2,includes(evidence,filters.size)],['cargo-alvo',1,includes(evidence,filters.role)]
  ];
  const confirmed=criteria.filter(([, ,fits])=>fits);
  const unknown=criteria.filter(([, ,fits])=>!fits);
  const fit=confirmed.reduce((score,[,weight])=>score+weight,0);
  const justification=[
   confirmed.length?'Indícios: '+confirmed.map(([label])=>label).join(', ')+'.':'Sem indícios textuais dos critérios.',
   unknown.length?'A confirmar: '+unknown.map(([label])=>label).join(', ')+'.':''
  ].filter(Boolean).join(' ');
  prospects.push({
   name,domain,site:safeUrl(match.url).origin,industry:industry||'A confirmar',
   email:contact.value,contactSource:safeUrl(contact.sources.find(source=>safeUrl(source.uri)).uri).href,
   discoverySource:safeUrl(match.url).href,
   pageTitle:typeof match.title==='string'?match.title.replace(/<[^>]*>/g,'').trim().slice(0,120):'',fit,justification
  });
 }
 return prospects;
}

function saveProspects(prospects){
 return tx(()=>{
  const day=today();
  const existing=existingContacts();
  const used=get('SELECT count(*) AS total FROM outbound_prospects WHERE day=?',day).total;
  let added=0;
  for(const prospect of prospects){
   if(used+added>=leadLimit())break;
   const key=companyKey(prospect.name);
   if(existing.names.has(key)||existing.domains.has(prospect.domain))continue;
   const id=randomUUID();
   const fact=prospect.fact|| (prospect.pageTitle
    ? `Encontrei a página “${prospect.pageTitle}” em ${prospect.domain}.`
    : `Encontrei a ${prospect.name} pelo site ${prospect.domain}.`);
   const draft=`Olá, equipe da ${prospect.name}. ${fact} Sou da AM Consultoria e ajudo equipes B2B a organizar o funil e o acompanhamento de propostas. Faz sentido conversar sobre como vocês acompanham as negociações hoje?\n\nSe preferirem não receber contatos comerciais da AM Consultoria, solicitem o descadastro em ${siteBase()}${optOut}${id}.`;
   run('INSERT INTO outbound_prospects(id,domain,company_key,data,day) VALUES(?,?,?,?,?)',id,prospect.domain,key,JSON.stringify({...prospect,draft}),day);
   existing.names.add(key);
   existing.domains.add(prospect.domain);
   added++;
  }
  return added;
 });
}

function prospectCard(res,row){
 const data=JSON.parse(row.data);
 const status=row.opted_out?'Descadastrado':row.approved_day?'Aprovado para envio manual':'Aguardando aprovação humana';
 const review=row.approved_day?'':res.locals.form(path+'/'+row.id+'/aprovar',button('Aprovar para envio manual'),'');
 return `<article class="panel admin-panel"><h2>${esc(data.name)} · ${data.fit}/10</h2><p>${status}</p>
  <p>${esc(data.industry)} · ${esc(data.justification)}</p>
  ${row.opted_out?'':`<p>${esc(data.email)}</p><p><a href="${esc(data.site)}">Site</a> · <a href="${esc(data.discoverySource)}">Fonte da empresa</a> · <a href="${esc(data.contactSource)}">Fonte do contato</a></p>
  <details><summary>Ver rascunho</summary>${data.draft.split('\n\n').map(line=>`<p>${esc(line)}</p>`).join('')}</details>${review}`}</article>`;
}

export function outbound(app){
 app.get(optOut+':id',optOutLimit,(req,res)=>{
  const row=get('SELECT opted_out FROM outbound_prospects WHERE id=?',req.params.id);
  if(!row)return res.sendStatus(404);
  const body=row.opted_out?'<p>Seu descadastro já está registrado.</p>':res.locals.form(optOut+req.params.id,button('Confirmar descadastro'));
  res.locals.page('Descadastro comercial',`<section><div class="wrap narrow"><h1>Descadastro comercial</h1>${body}</div></section>`);
 });
 app.post(optOut+':id',optOutLimit,(req,res)=>{
  const result=run("UPDATE outbound_prospects SET opted_out=1,data=json_remove(data,'$.email','$.draft','$.contactSource') WHERE id=?",req.params.id);
  if(!result.changes)return res.sendStatus(404);
  res.locals.go(optOut+req.params.id);
 });
}

export function outboundAdmin(app){
 app.get(path,(req,res)=>{
  const company=req.session.outboundCompany||{};
  delete req.session.outboundCompany;
  const items=all('SELECT * FROM outbound_prospects ORDER BY day DESC,rowid DESC LIMIT 100');
  const form=configured()?res.locals.form(path,input('segment','Segmento')+input('region','Região')+
   input('size','Porte')+input('role','Cargo-alvo')+button('Buscar empresas')):'<p class="notice">Configure BRAVE_SEARCH_API_KEY e HUNTER_API_KEY no Render para buscar empresas.</p>';
  res.locals.page('Prospecção ativa',`<section class="admin-content"><div class="wrap"><h1>Prospecção ativa</h1>
   <p>Limites diários de ${leadLimit()} novas empresas e ${approvalLimit()} aprovações para envio manual.</p>${form}
   <h2>Consultar empresa por CNPJ</h2>
   <p>A consulta gratuita preenche nome e atividade com dados cadastrais públicos da BrasilAPI.</p>
   ${res.locals.form(path+'/cnpj',input('cnpj','CNPJ da empresa')+button('Consultar CNPJ'))}
   ${company.source?`<p>${esc(company.location)} · <a href="${esc(company.source)}">Fonte cadastral</a></p>`:''}
   <h2>Cadastro gratuito</h2>
   <p>Encontre uma empresa em uma fonte pública e informe os dados abaixo. O painel prepara o rascunho e verifica duplicatas.</p>
   ${res.locals.form(path+'/cadastrar',input('name','Empresa',company.name)+input('industry','Segmento',company.industry)+input('site','Site da empresa','','url')+
    input('email','E-mail corporativo público, como comercial@empresa.com.br','','email')+
    input('source','Link da página pública que confirma o contato e o detalhe informado','','url')+
    input('fact','Frase que pode ser usada na primeira mensagem',company.fact)+input('fit','Nota de aderência de 0 a 10','','number')+
    input('justification','Por que a empresa se encaixa no perfil?')+button('Cadastrar e gerar rascunho'))}
   <h2>Empresas encontradas</h2>${items.map(row=>prospectCard(res,row)).join('')||'<p>Nenhuma empresa cadastrada pela prospecção.</p>'}</div></section>`);
 });
 app.post(path+'/cnpj',cnpjLimit,async(req,res)=>{
  const cnpj=typeof req.body.cnpj==='string'?req.body.cnpj.trim().replace(/[.\/\s-]/g,''):'';
  if(!/^\d{14}$/.test(cnpj))return res.locals.go(path,'Informe um CNPJ com 14 dígitos.');
  const url='https://brasilapi.com.br/api/cnpj/v1/'+cnpj;
  try{
   const response=await fetch(url,{signal:AbortSignal.timeout(8_000)});
   if(response.status===404)return res.locals.go(path,'CNPJ não encontrado. Confira o número.');
   if(!response.ok)throw Error('BrasilAPI indisponível');
   const data=await response.json();
   const name=(data.nome_fantasia||data.razao_social||'').trim().slice(0,100);
   const industry=(data.cnae_fiscal_descricao||'').trim().slice(0,100);
   const location=[data.municipio,data.uf].filter(Boolean).join(' / ');
   if(!name)return res.locals.go(path,'A consulta não retornou um nome para esse CNPJ.');
   req.session.outboundCompany={name,industry,location,source:url,
    fact:location?`Vi que a ${name} está cadastrada em ${location}.`:''};
   return res.locals.go(path,'Dados preenchidos. Confira o cadastro e acrescente o site e o contato comercial.');
  }catch{
   return res.locals.go(path,'A consulta de CNPJ está indisponível. Tente novamente ou use o cadastro gratuito.');
  }
 });
 app.post(path+'/cadastrar',(req,res)=>{
  const parsed=manualProspect.safeParse(req.body);
  if(!parsed.success)return res.locals.go(path,'Confira o site, a fonte pública, o e-mail corporativo e a nota de 0 a 10.');
  const {site,email,source,...data}=parsed.data;
  const domain=domainOf(site);
  if(ignoredDomains.test(domain)||email.split('@')[1].toLowerCase()!==domain)
   return res.locals.go(path,'Use um e-mail corporativo genérico do mesmo domínio do site da empresa.');
  const publicSource=safeUrl(source).href;
  const added=saveProspects([{...data,domain,site:safeUrl(site).origin,email,discoverySource:publicSource,contactSource:publicSource}]);
  res.locals.go(path,added?'Empresa cadastrada. Rascunho aguardando aprovação humana.':
   'O limite diário foi atingido ou a empresa já consta na base ou na lista de descadastro.');
 });
 app.post(path,searchLimit,async(req,res)=>{
  const parsed=profile.safeParse(req.body);
  if(!parsed.success)return res.locals.go(path,'Preencha segmento, região, porte e cargo-alvo, com até 100 caracteres cada.');
  if(!configured())return res.locals.go(path,'Configure as chaves do Brave Search e do Hunter.');
  const used=get('SELECT count(*) AS total FROM outbound_prospects WHERE day=?',today()).total;
  if(used>=leadLimit())return res.locals.go(path,'O limite diário de novas empresas foi atingido.');
  try{
   const matches=await discover(parsed.data,Math.min(leadLimit()-used,8),existingContacts());
   const inserted=saveProspects(matches);
   return res.locals.go(path,inserted?`${inserted} empresa(s) adicionada(s) para revisão.`:'Nenhuma empresa nova com contato corporativo público foi confirmada nesta busca.');
  }catch{
   return res.locals.go(path,'Não foi possível concluir a busca. Confira as chaves e cotas do Brave Search e do Hunter.');
  }
 });
 app.post(path+'/:id/aprovar',(req,res)=>{
  const result=tx(()=>{
   const day=today();
   if(get('SELECT count(*) AS total FROM outbound_prospects WHERE approved_day=?',day).total>=approvalLimit())return 'Limite diário de aprovações atingido.';
   const changed=run('UPDATE outbound_prospects SET approved_day=? WHERE id=? AND approved_day IS NULL AND opted_out=0',day,req.params.id);
   return changed.changes?'Rascunho aprovado para envio manual.':'O rascunho já foi aprovado ou não está disponível.';
  });
  res.locals.go(path,result);
 });
}
