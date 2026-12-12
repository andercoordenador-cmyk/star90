import {randomUUID, createHash} from 'node:crypto';
import {all, get, run, tx, read} from './db.js';
import {normalizeCnpj} from './cnpj-lookup.js';
import {dateOK} from './method.js';

export const classifications = {
 active:'Cliente ativo STAR 90', diagnosis:'Cliente em diagnóstico', prospect:'Prospect',
 historical:'Projeto histórico autorizado', anonymous:'Estudo de caso anonimizado', training:'Empresa modelo para treinamento'
};
export const sourceKinds = {
 meeting:'Reunião', document:'Documento', diagnosis:'Diagnóstico', decision:'Decisão',
 delivery:'Entrega', opportunity:'Oportunidade de crescimento', note:'Histórico'
};
export const profileFields = {
 entrepreneur:'Empresário ou decisor', city:'Cidade', state:'Estado', model:'Modelo de negócio',
 staff:'Quantidade de colaboradores', sales:'Estrutura comercial', offerings:'Produtos e serviços',
 pains:'Principais dores', goals:'Objetivos estratégicos e metas', responsible:'Responsáveis'
};
export const pillars = {
 strategy:['Estratégia e gestão','Objetivos formalizados','Responsáveis definidos','Indicadores acompanhados','Ritual de revisão'],
 sales:['Comercial e vendas','Funil definido','Critérios de passagem','Conversão medida por etapa','Revisão periódica das perdas'],
 marketing:['Marketing e aquisição','Público definido','Canais instrumentados','Custo de aquisição medido','Testes recorrentes'],
 finance:['Financeiro','Fluxo de caixa atualizado','Margem medida','Orçamento formalizado','Revisão periódica de desvios'],
 operations:['Processos e operação','Processos mapeados','Padrões documentados','Qualidade medida','Melhorias acompanhadas'],
 people:['Pessoas e liderança','Papéis definidos','Metas por função','Rotina de feedback','Plano de desenvolvimento'],
 customer:['Experiência e sucesso do cliente','Jornada formalizada','Satisfação medida','Retenção acompanhada','Tratamento de causas recorrentes'],
 technology:['Tecnologia e automação','Sistemas inventariados','Controles de acesso revisados','Integrações monitoradas','Automações avaliadas']
};
export const phases = ['Diagnóstico e organização','Implementação','Performance e escala'];
export const libraryKinds = ['Problema recorrente','Estratégia','Solução comprovada','Processo','Diagnóstico','Script comercial','Indicador','Boa prática','Plano reutilizável'];
export const isKey = (object,key) => typeof key==='string' && Object.hasOwn(object,key);
export const clean = (value,max=300) => typeof value==='string' && value.trim().length<=max ? value.trim() : '';
export const normalized = value => String(value??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('pt-BR').trim().replace(/\s+/g,' ');
export const priorities = {low:'Baixa',normal:'Normal',high:'Alta'};
export const actionStatuses = {pending:'Pendente',doing:'Em andamento',done:'Concluída'};
export const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date());
const dayOffset = (start,days) => new Date(Date.parse(start)+days*86400000).toISOString().slice(0,10);
const stamp = (scope,actor,operation,detail) => run(
 'INSERT INTO company_intelligence_history(workspace_id,company_id,actor,operation,detail) VALUES (?,?,?,?,?)',
 ...scope,actor,operation,JSON.stringify(detail)
);
const companiesSql = `SELECT c.*,i.classification,i.profile,i.updated_at,i.segment,p.paused
 FROM crm_companies c LEFT JOIN company_intelligence i ON i.workspace_id=c.workspace_id AND i.company_id=c.id
 LEFT JOIN projects p ON p.id=c.project_id WHERE c.workspace_id=?`;
function hydrate(row){
 const legacy=row.project_id ? read(row.project_id,'companyProfile') : undefined;
 return {...row,profile:JSON.parse(row.profile||'{}'),cnpj:row.cnpj||legacy?.data.cnpj,
  segment:row.segment||legacy?.data.primaryActivity||'',location:legacy?.data.location};
}
export function companies(workspace){
 const contactNames=new Map();
 for(const row of all(`SELECT l.company_id,c.name FROM crm_company_contacts l JOIN crm_contacts c
  ON c.id=l.contact_id AND c.workspace_id=l.workspace_id WHERE l.workspace_id=? AND l.ended_at IS NULL AND c.archived_at IS NULL
  UNION ALL SELECT c.id,p.name FROM crm_companies c JOIN portfolio_contacts p ON p.project=c.project_id WHERE c.workspace_id=?`,
 workspace,workspace)){
  const names=contactNames.get(row.company_id)||[];
  names.push(row.name);
  contactNames.set(row.company_id,names);
 }
 return all(companiesSql+' AND c.archived_at IS NULL ORDER BY c.name,c.id',workspace)
  .map(row=>({...hydrate(row),contacts:contactNames.get(row.id)||[]}));
}
export function company([workspace,id]){
 const row=get(companiesSql+' AND c.id=?',workspace,id);
 return row ? hydrate(row) : null;
}
export function saveProfile(workspace,id,actor,body){
 const existing=id?company([workspace,id]):null;
 const name=clean(body.name);
 const cnpj=normalizeCnpj(clean(body.cnpj,32));
 const segment=clean(body.segment,120);
 const reference=clean(body.reference,500);
 const classification=body.classification||null;
 const profile=Object.fromEntries(Object.keys(profileFields).map(key=>[key,clean(body[key],2000)]));
 if(!name||!reference||body.cnpj&&!cnpj||classification&&!isKey(classifications,classification)||
  profile.staff&&!/^\d{1,8}$/.test(profile.staff)||id&&!existing) return 'Confira a identificação, a classificação, a origem e a quantidade de colaboradores.';
 if(existing?.project_id && name!==existing.name) return 'Edite o nome no cadastro do projeto vinculado.';
 return tx(()=>{
  const candidates=all(companiesSql,workspace);
  const duplicate=candidates.map(hydrate).find(row=>row.id!==id&&(
   cnpj&&normalizeCnpj(row.cnpj)===cnpj||
   normalized(row.name)===normalized(name)&&(!cnpj||!row.cnpj)
  ));
  if(duplicate) return 'Empresa já cadastrada. Localize e edite a ficha existente.';
  const companyId=id||randomUUID();
  if(id)run('UPDATE crm_companies SET name=?,cnpj=? WHERE workspace_id=? AND id=?',name,cnpj||null,workspace,id);
  else run('INSERT INTO crm_companies(workspace_id,id,name,cnpj) VALUES (?,?,?,?)',workspace,companyId,name,cnpj||null);
  run(`INSERT INTO company_intelligence(workspace_id,company_id,classification,segment,profile) VALUES (?,?,?,?,?)
   ON CONFLICT(workspace_id,company_id) DO UPDATE SET classification=excluded.classification,segment=excluded.segment,
   profile=excluded.profile,updated_at=CURRENT_TIMESTAMP`,workspace,companyId,classification,segment,JSON.stringify(profile));
  stamp([workspace,companyId],actor,'Ficha revisada',{name,cnpj,classification,segment,profile,reference});
  return {id:companyId};
 });
}
export function saveSource(scope,actor,body,file){
 const {kind}=body;
 const title=clean(body.title);
 const reference=clean(body.reference,500);
 const authorization=clean(body.authorization,500);
 const date=clean(body.date,10);
 const content=clean(file?.text??body.content,180000);
 if(!isKey(sourceKinds,kind)||!title||!reference||!authorization||!dateOK(date)||!content) return 'Informe tipo, título, data, origem, autorização e conteúdo legível.';
 const aiAllowed=Number(body.aiAllowed==='on');
 const digest=createHash('sha256').update(content).digest('hex');
 return tx(()=>{
  const id=randomUUID();
  const result=run(`INSERT INTO company_sources
   (workspace_id,company_id,id,kind,title,occurred_on,reference,authorization,ai_allowed,content,content_hash,filename,actor)
   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(workspace_id,company_id,kind,occurred_on,reference,content_hash) DO NOTHING`,
   ...scope,id,kind,title,date,reference,authorization,aiAllowed,content,digest,file?.name||null,actor);
  if(!result.changes)return 'Esta fonte já foi registrada nesta ficha.';
  stamp(scope,actor,'Fonte registrada',{id,kind,title,date,reference,authorization,aiAllowed});
  return 'Fonte registrada.';
 });
}
export const source = (scope,id) => get('SELECT * FROM company_sources WHERE workspace_id=? AND company_id=? AND id=?',...scope,id);
export const sources = scope => all(`SELECT id,kind,title,reference,filename,occurred_on FROM company_sources
 WHERE workspace_id=? AND company_id=? ORDER BY occurred_on DESC,created_at DESC,id`,...scope);
export const assessments = scope => all('SELECT * FROM company_assessments WHERE workspace_id=? AND company_id=?',...scope);
export function assess(scope,actor,body){
 if(!isKey(pillars,body.pillar))return 'Escolha um pilar.';
 const checks=[1,2,3,4].map(i=>body['check'+i]);
 const justification=clean(body.justification,2000);
 const sourceId=clean(body.source,40);
 if(checks.some(check=>!['yes','no','unknown'].includes(check))||!justification||!source(scope,sourceId))
  return 'Preencha os critérios, a justificativa e uma fonte da empresa.';
 const score=checks.includes('unknown')?null:25*checks.filter(check=>check==='yes').length;
 return tx(()=>{
  run(`INSERT INTO company_assessments VALUES (?,?,?,?,?,?,?) ON CONFLICT(workspace_id,company_id,pillar)
   DO UPDATE SET source_id=excluded.source_id,checks=excluded.checks,score=excluded.score,justification=excluded.justification`,
   ...scope,body.pillar,sourceId,JSON.stringify(checks),score,justification);
  stamp(scope,actor,'Avaliação de maturidade',{pillar:body.pillar,source:sourceId,checks,score,justification});
  return score===null?'Pilar marcado como a avaliar.':'Avaliação registrada.';
 });
}
const planTemplates=[
 ['Levantar indicadores e identificar gargalos','Indicadores com linha de base','Linha de base e gargalos documentados','high'],
 ['Priorizar oportunidades imediatas de receita','Oportunidades priorizadas','Oportunidades e critérios de prioridade revisados','high'],
 ['Estruturar processos e responsabilidades','Processos com responsáveis','Processos prioritários e papéis documentados','high'],
 ['Implantar indicadores, rotinas e treinamento','Equipe treinada','Rotinas testadas, indicadores publicados e equipe treinada','normal'],
 ['Analisar resultados, corrigir desvios e otimizar a operação','Desvios com contramedida','Contramedidas definidas e resultados comparados à linha de base','high'],
 ['Desenvolver a liderança e planejar o próximo ciclo','Prioridades com responsáveis','Prioridades e responsabilidades do próximo ciclo aprovadas','normal']
];
export function generatePlan(scope,actor,start){
 if(!dateOK(start)||start>'9999-09-30')return 'Informe uma data válida para o início do ciclo.';
 return tx(()=>{
  const id=randomUUID();
  const result=run('INSERT INTO company_plans VALUES (?,?,?,?) ON CONFLICT(workspace_id,company_id,starts_on) DO NOTHING',...scope,id,start);
  if(!result.changes)return 'Já existe um plano com essa data de início.';
  const responsible=company(scope).profile.responsible||null;
  planTemplates.forEach(([title,metric,expected,priority],index)=>{
   const phase=Math.floor(index/2)+1;
   run('INSERT INTO company_actions VALUES (?,?,?,?,?,?,?,?,?,?,?,?,NULL)',
    ...scope,id,randomUUID(),phase,title,responsible,dayOffset(start,phase*30-1),priority,metric,expected,'pending');
  });
  stamp(scope,actor,'Plano gerado',{id,start});
  return 'Plano inicial gerado para revisão.';
 });
}
export function updateAction(scope,actor,id,body){
 const action=get(`SELECT a.*,p.starts_on FROM company_actions a JOIN company_plans p
  ON p.workspace_id=a.workspace_id AND p.company_id=a.company_id AND p.id=a.plan_id
  WHERE a.workspace_id=? AND a.company_id=? AND a.id=?`,...scope,id);
 if(!action)return 'Ação indisponível.';
 const data={title:clean(body.title),responsible:clean(body.responsible),due:clean(body.due,10),priority:body.priority,
  metric:clean(body.metric),expected:clean(body.expected),status:body.status,evidence:clean(body.evidence,40)};
 if(!data.title||!data.metric||!data.expected||!dateOK(data.due)||!isKey(priorities,data.priority)||!isKey(actionStatuses,data.status)||
  data.due<dayOffset(action.starts_on,(action.phase-1)*30)||data.due>dayOffset(action.starts_on,action.phase*30-1)||
  data.status==='done'&&!data.responsible||data.status==='done'&&!data.evidence||data.evidence&&!source(scope,data.evidence))
  return 'Confira os campos, o prazo dentro da fase e, para conclusão, o responsável e a evidência.';
 return tx(()=>{
  run(`UPDATE company_actions SET title=?,responsible=?,due_on=?,priority=?,metric=?,expected=?,status=?,evidence_id=?
   WHERE workspace_id=? AND company_id=? AND id=?`,data.title,data.responsible||null,data.due,data.priority,
   data.metric,data.expected,data.status,data.evidence||null,...scope,id);
  stamp(scope,actor,'Ação revisada',{id,...data});
  return 'Ação atualizada.';
 });
}
export function saveMetric(scope,actor,body){
 const name=clean(body.name,120);
 const unit=clean(body.unit,40);
 const period=clean(body.period,10);
 const raw=clean(body.value,32).replace(',','.');
 const value=Number(raw);
 const evidence=clean(body.source,40);
 if(!name||!unit||!dateOK(period)||!/^-?\d+(\.\d+)?$/.test(raw)||!Number.isFinite(value)||!source(scope,evidence))
  return 'Informe indicador, unidade, data, valor numérico e fonte.';
 return tx(()=>{
  run(`INSERT INTO company_metrics VALUES (?,?,?,?,?,?,?) ON CONFLICT(workspace_id,company_id,name,unit,period)
   DO UPDATE SET value=excluded.value,source_id=excluded.source_id`,...scope,name,unit,period,value,evidence);
  stamp(scope,actor,'Indicador registrado',{name,unit,period,value,source:evidence});
  return 'Indicador registrado.';
 });
}
export const actionsFor = scope => all(`SELECT a.*,p.starts_on FROM company_actions a JOIN company_plans p
 ON p.workspace_id=a.workspace_id AND p.company_id=a.company_id AND p.id=a.plan_id
 WHERE a.workspace_id=? AND a.company_id=? ORDER BY p.starts_on DESC,a.phase,a.due_on,a.title`,...scope);
