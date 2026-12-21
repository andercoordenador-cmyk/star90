import {triggers} from './inside-sales.js';
import {randomUUID} from 'node:crypto';
import {all} from './db.js';
import {area,button,esc,input} from './view.js';
import {rateLimit} from 'express-rate-limit';
import {askCommercialAi} from './crm-kanban-ai.js';
import {canWrite,instant,normalizeSearch,kanbanUrl,localDay,manager,sources} from './crm-lead-data.js';
import {automaticEvents,readSdrSettings,sdrStages,trustedEvents} from './crm-sdr-settings.js';
import {leadSdrState,sdrAnswers,sdrContacts,sdrIdentityLinks,sdrMessages,sdrTasks,usage} from './crm-sdr.js';

export const sdrUrl=(workspace,section='',extra={})=>'/admin/crm/sdr'+(section?'/'+section:'')+'?'+new URLSearchParams({workspace,...extra});
const hidden=(name,value)=>`<input type="hidden" name="${esc(name)}" value="${esc(value)}">`;
const select=(name,label,choices,current)=>`<label>${esc(label)}<select name="${esc(name)}">${choices.map(([id,title])=>
 `<option value="${esc(id)}"${id===current?' selected':''}>${esc(title)}</option>`).join('')}</select></label>`;
const modelPicker=()=>select('model','Modelo inicial',[['inside','Inside Sales IA'],['furniture','Móveis planejados']],'inside');
const link=(url,label)=>`<a class="button" href="${esc(url)}">${esc(label)}</a>`;
const labels={whatsapp:sources.whatsapp,instagram:sources.instagram,openwa:sources.openwa};
const stamp=(value,tz)=>new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:tz}).format(value);
const members=id=>all("SELECT user_email,role FROM crm_memberships WHERE workspace_id=? AND active=1 ORDER BY user_email",id);
const sdrRoles=[['sales','Vendedor'],['reader','Leitura'],['admin','Gestor']];
const channelRows=id=>all(`SELECT c.id,c.platform,c.label,c.enabled,c.mode,c.checked_at,c.connection_state,
 c.secret IS NOT NULL AS configured,
 (SELECT MAX(m.occurred_at) FROM crm_sdr_messages m WHERE m.workspace_id=c.workspace_id AND m.channel_id=c.id AND m.direction='in') AS received_at,
 (SELECT MAX(m.occurred_at) FROM crm_sdr_messages m WHERE m.workspace_id=c.workspace_id AND m.channel_id=c.id AND m.direction='out' AND m.status='accepted') AS sent_at
 FROM crm_sdr_channels c WHERE c.workspace_id=? ORDER BY c.platform,c.label`,id);
const inboxPageSize=40;
const searchText=value=>typeof value==='string'?value.trim().slice(0,120):'';
const inboxSearch=sql=>[...'áàâãéêíóôõúç'].reduce((value,char,index)=>{
 const plain='aaaaeeiooouc'[index];
 return `replace(replace(${value},'${char}','${plain}'),'${char.toUpperCase()}','${plain}')`;
},`lower(${sql})`);
const inboxDigits=sql=>[...' +().-'].reduce((value,char)=>`replace(${value},'${char}','')`,sql);
function page(req,res,title,content){
 const {id,name,role}=req.crmWorkspace,settings=readSdrSettings(id);
 res.locals.page(title,`<link rel="stylesheet" href="/crm-sdr.css"><section class="admin-content"><div class="wrap sdr-page">
  <div class="admin-heading"><div><a href="/admin/crm?workspace=${encodeURIComponent(id)}">CRM</a><h1>${esc(title)}</h1><p class="muted">${esc(name)}</p></div></div>
  <nav class="sdr-actions" aria-label="Comercial">${link(sdrUrl(id),'Caixa de entrada')}
   ${settings?link(kanbanUrl({workspace:id,pipeline:settings.pipeline}),settings.inside?.enabled?'Funil comercial':'Funil de móveis planejados'):''}
   ${manager(role)?link(sdrUrl(id,'configuracao'),'Configuração')+link(sdrUrl(id,'indicadores'),'Indicadores do SDR'):''}</nav>
  ${content}</div></section>`);
}
export function sdrHome(req,res,settings,demo){
 const {id,role,timezone}=req.crmWorkspace;
 if(!settings)return page(req,res,'Caixa de entrada',
  manager(role)?res.locals.form(sdrUrl(id,'instalar'),modelPicker()+button('Instalar modelo'),'panel admin-panel'):'<p>O gestor pode configurar o atendimento neste workspace.</p>');
 const channel=typeof req.query.canal==='string'&&Object.hasOwn(labels,req.query.canal)?req.query.canal:'';
 const search=searchText(req.query.busca);
 const text=normalizeSearch(search);
 const digits=/^[0-9+(). -]+$/.test(search)?search.replace(/\D/g,''):'';
 const pageNumber=typeof req.query.pagina==='string'&&/^[1-9][0-9]{0,4}$/.test(req.query.pagina)?Number(req.query.pagina):1;
 const ownerOnly=role==='sales';
 const rows=all(`SELECT l.data,p.lead_id,p.owner_email,s.mode,s.opted_out_at,s.summary,c.platform,m.occurred_at,m.body
  FROM crm_sdr_state s JOIN crm_lead_pipeline p ON p.workspace_id=s.workspace_id AND p.lead_id=s.lead_id
  JOIN leads l ON l.id=p.lead_id
  JOIN crm_sdr_messages m ON m.workspace_id=s.workspace_id AND m.id=(SELECT m2.id FROM crm_sdr_messages m2
   JOIN crm_sdr_channels c2 ON c2.workspace_id=m2.workspace_id AND c2.id=m2.channel_id
   WHERE m2.workspace_id=s.workspace_id AND m2.lead_id=s.lead_id AND (?='' OR c2.platform=?) ORDER BY m2.id DESC LIMIT 1)
  JOIN crm_sdr_channels c ON c.workspace_id=m.workspace_id AND c.id=m.channel_id
  WHERE s.workspace_id=? AND (?=0 OR p.owner_email=?)
   AND (?='' OR instr(${inboxSearch("coalesce(json_extract(l.data,'$.name'),'')||' '||coalesce(json_extract(l.data,'$.company'),'')")},?)>0
    OR (?<>'' AND (instr(${inboxDigits("coalesce(json_extract(l.data,'$.phone'),'')")},?)>0 OR instr(${inboxDigits("coalesce(p.whatsapp,'')")},?)>0)))
  ORDER BY m.id DESC LIMIT ? OFFSET ?`,channel,channel,id,Number(ownerOnly),req.user.email,text,text,digits,digits,digits,
  inboxPageSize+1,(pageNumber-1)*inboxPageSize);
 const hasNext=rows.length>inboxPageSize;
 const query={canal:channel,busca:search,pagina:String(pageNumber)};
 const messages=rows.slice(0,inboxPageSize).map(row=>`<li><div><a href="${esc(kanbanUrl({workspace:id,pipeline:settings.pipeline,lead:row.lead_id,caixa:'1',canal:channel,buscaCaixa:search,pagina:pageNumber}))}">${esc(JSON.parse(row.data).name)}</a>
 <span class="muted"> · ${esc(labels[row.platform])} · ${esc(stamp(row.occurred_at,timezone))}</span>
 <p>${esc(row.body.slice(0,220))}</p></div><span>${row.opted_out_at?'Contato bloqueado':row.mode==='human'?'Atendimento humano':'SDR'}</span></li>`).join('');
 const pending=all(`SELECT t.*,l.data FROM crm_sdr_tasks t JOIN crm_lead_pipeline p ON p.workspace_id=t.workspace_id AND p.lead_id=t.lead_id
  JOIN leads l ON l.id=t.lead_id WHERE t.workspace_id=? AND p.pipeline_id=? AND t.completed_at IS NULL AND (?=0 OR p.owner_email=?)
  ORDER BY t.due_at LIMIT 50`,id,settings.pipeline,Number(ownerOnly),req.user.email);
 page(req,res,'Caixa de entrada',`<details class="panel admin-panel" ${pending.length?'open':''}><summary>Inside Sales IA · Próximas tarefas dos SDRs</summary>
 <ul>${pending.map(t=>`<li>${link(kanbanUrl({workspace:id,pipeline:settings.pipeline,lead:t.lead_id}),JSON.parse(t.data).name)} · ${esc(t.title)} · ${esc(stamp(t.due_at,timezone))}${t.due_at<Date.now()?' · Vencida':''}</li>`).join('')||'<li>Sem pendências</li>'}</ul></details><form method="get" class="sdr-actions">${hidden('workspace',id)}
  ${input('busca','Buscar por nome ou telefone',search,'search',false)}
  ${select('canal','Canal',[['','Todos'],...Object.entries(labels)],channel)}${button('Filtrar')}</form>
  ${messages?`<ul class="admin-list sdr-inbox">${messages}</ul>`:'<p class="muted">Nenhuma conversa neste filtro.</p>'}
  ${hasNext||pageNumber>1?`<nav class="sdr-actions" aria-label="Páginas de conversas">
   ${pageNumber>1?link(sdrUrl(id,'',{...query,pagina:pageNumber-1}),'Página anterior'):''}
   <span>Página ${pageNumber}</span>${hasNext?link(sdrUrl(id,'',{...query,pagina:pageNumber+1}),'Próxima página'):''}</nav>`:''}
  ${demo&&manager(role)?`<details class="panel admin-panel"><summary>Simular mensagem recebida</summary>
   ${res.locals.form(sdrUrl(id,'demo'),select('platform','Canal',Object.entries(labels),'openwa')+
   input('contact','Identificador fictício','5511999999999')+area('text','Mensagem')+button('Simular'),'sdr-form')}</details>`:''}`);
}
function channelStatus(row,timezone){
 if(row.mode==='demo')return 'Demonstração';
 if(!row.configured)return 'Configuração pendente';
 const state={connected:'Sessão conectada',disconnected:'Sessão desconectada',unavailable:'Gateway indisponível'};
 const connection=row.platform==='openwa'?(state[row.connection_state]||'Sessão ainda não verificada'):'Conta autorizada';
 const report=[row.enabled?'Habilitado':'Pausado',connection,
  row.checked_at?'Verificado em '+stamp(row.checked_at,timezone):'',
  row.received_at?'Último recebimento '+stamp(row.received_at,timezone):'Recebimento pendente',
  row.sent_at?'Último envio aceito '+stamp(row.sent_at,timezone):'Envio pendente'];
 return report.filter(Boolean).join(' · ');
}
export function sdrSettingsPage(req,res,options){
 const {id}=req.crmWorkspace,{settings,wa,nonce,ig,openwa,local,canProvision,invite}=options;
 const editor=settings?settingsEditor(res,id,settings,req.crmWorkspace):res.locals.form(sdrUrl(id,'instalar'),modelPicker()+button('Instalar modelo'),'panel admin-panel');
 const channels=settings?channelRows(id).map(row=>`<li><div><strong>${esc(row.label)}</strong><p>${esc(labels[row.platform])}
 · ${esc(channelStatus(row,req.crmWorkspace.timezone))}</p></div>
 ${row.configured&&row.platform==='openwa'&&(openwa||local)?res.locals.form(sdrUrl(id,'canais/'+row.id+'/verificar'),button('Verificar sessão'),'sdr-actions'):''}
 ${row.configured||row.mode==='demo'?res.locals.form(sdrUrl(id,'canais/'+row.id),hidden('enabled',row.enabled?'0':'1')+button(row.enabled?'Pausar':'Ativar'),'sdr-actions'):''}</li>`).join(''):'';
 const openwaForm=openwa?res.locals.form(sdrUrl(id,'openwa'),input('label','Nome do canal','','text',false)+
  input('session','ID da sessão')+
  '<label>Chave de API da sessão<input type="password" name="token" maxlength="512" autocomplete="new-password" required></label>'+
  '<label>Segredo de assinatura do webhook<input type="password" name="webhook" maxlength="512" autocomplete="new-password" required></label>'+
  button('Salvar canal OpenWA'),'sdr-form'):'<p class="muted">Configure OPENWA_GATEWAY_URL e SDR_TOKEN_KEY no servidor.</p>';
 const metaWa=wa?`<details><summary>Conectar WhatsApp Business pela Meta</summary>
  ${res.locals.form(sdrUrl(id,'whatsapp'),hidden('nonce',nonce)+hidden('business','')+hidden('phone','')+hidden('code','')+
    '<label>PIN do número, se for registrar agora<input name="pin" type="password" pattern="[0-9]{6}" inputmode="numeric" maxlength="6" autocomplete="off"></label>'+
    `<button type="button" class="button" data-sdr-meta data-app="${esc(wa.app)}" data-config="${esc(wa.config)}" data-version="${esc(wa.version)}">Conectar com a Meta</button><p role="status" data-meta-status></p>`,'sdr-form')}
  </details>`:'';
 const metaIg=ig?res.locals.form(sdrUrl(id,'instagram'),button('Conectar Instagram profissional'),'sdr-actions'):'<p class="muted">Para conectar o Instagram, configure o aplicativo Meta, o token de verificação do webhook e a chave do SDR no servidor.</p>';
 const memberList=members(id).map(m=>`<li>${esc(m.user_email)} · ${esc(m.role==='owner'?'Proprietário':sdrRoles.find(r=>r[0]===m.role)?.[1])}</li>`).join('');
 page(req,res,'Configuração do SDR',`<script src="/crm-sdr.js" defer></script>
  ${settings?`<section class="panel admin-panel"><h2>Canais</h2>${channels?`<ul class="admin-list">${channels}</ul>`:''}
   <details open><summary>Conectar WhatsApp via OpenWA</summary>
    ${local?res.locals.form(sdrUrl(id,'openwa'),'<label>Conexão local do WhatsApp<input id="conexao-local" type="password" name="pairing" autocomplete="off" placeholder="Cole o código privado do computador" maxlength="1024" required></label>'+button('Conectar WhatsApp local'),'sdr-form'):''}
    ${openwa||!local?`<p>No gateway, vincule o aparelho e cadastre <code>/webhooks/sdr/openwa</code> do seu domínio para o evento <code>message.received</code>. Use o mesmo segredo de assinatura no gateway e nesta tela.</p>
    ${openwaForm}`:' '}</details>${metaWa}${metaIg}</section>`:''}${editor}
  <section class="panel admin-panel"><h2>Equipe</h2>
   ${invite?`<label>Link individual para definir a senha<input readonly value="${esc(invite)}"></label><p>O link expira em 72 horas.</p>`:''}
   <ul>${memberList}</ul>
   ${res.locals.form(sdrUrl(id,'usuario'),input('email','E-mail','','email')+select('role','Permissão',sdrRoles,'sales')+button('Criar acesso'),'sdr-form')}</section>
  ${canProvision?`<details class="panel admin-panel"><summary>Criar workspace de cliente</summary>
   ${res.locals.form(sdrUrl(id,'empresa'),modelPicker()+input('company','Nome da empresa')+input('email','E-mail do proprietário','','email')+
    button('Criar workspace'),'sdr-form')}</details>`:''}`);
}
function settingsEditor(res,id,settings,workspace){
 const stages=sdrStages(id,settings.pipeline),days=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
 const field=(key,title,value='',max=180)=>`<label>${title}<input data-prop="${key}" maxlength="${max}" value="${esc(value)}" ${key==='greeting'?'':'required'}></label>`;
 const choice=(key,title,options,value)=>select(key,title,options,value).replace('name=', 'data-prop=');
 const byChannel=value=>choice('channel','Canal',[['','Todos'],...Object.entries(labels)],value);
 const agent=(a={})=>`<fieldset data-line>${field('name','Nome do agente',a.name,60)}${byChannel(a.channel)}
  ${field('focus','Especialidade e orientação para a análise',a.focus,500)}${field('greeting','Saudação opcional sem pergunta',a.greeting,200)}
  <button type="button" class="button" data-delete>Remover agente</button></fieldset>`;
 const rule=(r={})=>`<fieldset data-line><div class="sdr-actions">${choice('event','Quando',Object.entries(triggers),r.event)}
  ${byChannel(r.channel)}${choice('stage','Etapa atual',[['','Qualquer'],...stages.map(s=>[s.id,s.name])],r.stage)}
  ${choice('action','Ação',[['task','Criar tarefa'],['alert','Registrar alerta']],r.action)}
  <label>Prazo em minutos<input type="number" data-prop="minutes" required min="0" max="43200" value="${r.minutes??0}"></label></div>
  ${field('title','Descrição',r.title)}<button type="button" class="button" data-delete>Remover regra</button></fieldset>`;
 const editor=(key,title,rows,render)=>`<details data-editor="${key}"><summary>${title}</summary>
  <div data-list>${(rows||[]).map(render).join('')}</div><template>${render()}</template>
  <button class="button" type="button" data-append>Adicionar</button></details>`;
 const stageRows=stages.map((s,index)=>`<div class="sdr-stage-row" data-sdr-stage data-id="${esc(s.id)}">
  <label>Ordem<input data-order type="number" min="1" max="25" required value="${index+1}"></label>
  <label>Nome da etapa<input data-stage-name required maxlength="70" value="${esc(s.name)}"></label></div>`).join('');
 const question=q=>`<div class="sdr-question" data-sdr-question>
  <label>Campo<input data-key required pattern="[a-z][a-z0-9_]{0,31}" value="${esc(q.id)}"></label>
  <label>Pergunta<input data-question required maxlength="250" value="${esc(q.label)}"></label>
  <label>Respostas compatíveis, separadas por vírgula<input data-allowed value="${esc(q.allowed.join(', '))}"></label>
  <label class="sdr-check"><input data-required type="checkbox"${q.required?' checked':''}> Obrigatória</label>
  <button type="button" class="button" data-remove-question>Remover pergunta</button></div>`;
 const mapping=(group,rules)=>Object.entries(group).map(([event,title])=>select(event,title,[
  ['', 'Sem transição'],...stages.filter(s=>s.kind===(event==='won'?'won':event==='lost'?'lost':'open')).map(s=>[s.id,s.name])
 ],rules[event])).join('');
 return `<section class="panel admin-panel"><h2>Atendimento e funil</h2>
  ${res.locals.form(sdrUrl(id,'salvar'),hidden('version',settings.version)+hidden('settings','')+hidden('stages','')+
  `<label class="sdr-check"><input name="auto" type="checkbox"${settings.auto?' checked':''}> Ativar respostas e regras automáticas</label>
   <fieldset><legend>Inside Sales IA</legend>
   <label class="sdr-check"><input name="inside" type="checkbox"${settings.inside?.enabled?' checked':''}> Ativar metodologia nesta empresa</label>
   <p>A IA atende 24h com respostas automáticas ativas. Os dias e horários abaixo regem a equipe humana. Para MQL por perfil, defina pelo menos uma lista de respostas compatíveis.</p>
   <label class="sdr-check"><input type="checkbox" name="mqlOnWin"${settings.inside?.mqlOnWin?' checked':''}> Registrar MQL somente na venda ganha</label>
   <p>Nesse modo, completar a pré-qualificação inicia as ligações. Em Movimentações autorizadas, use uma etapa aberta de pré-qualificação para “Qualificação concluída”. Somente a venda ganha registra o MQL, sem iniciar novas ligações.</p>
   ${input('workspaceName','Nome da empresa no CRM',workspace.name)}
   ${select('timezone','Fuso horário da empresa',Array.from(new Set([workspace.timezone,'UTC',...Intl.supportedValuesOf('timeZone')])).map(t=>[t,t]),workspace.timezone)}
   ${select('distribution','Distribuição de leads',[['fixed','Responsável padrão'],['balanced','Vendedor com menos leads abertos, com fallback para o responsável padrão']],settings.inside?.distribution)}
   ${input('segment','Segmento',settings.inside?.segment||'','text',false)}
   ${area('icp','Perfil de cliente ideal (contexto da IA)',settings.inside?.icp||'',false)}
   ${input('greeting','Saudação sem pergunta',settings.inside?.greeting||'Olá! Aqui é o atendimento comercial.')}
   ${area('holidays','Feriados em AAAA-MM-DD, um por linha',settings.inside?.holidays.join('\n')||'',false)}
   <div class="sdr-actions"><label>2ª ligação · minutos úteis<input name="second" type="number" min="1" max="2400" required value="${settings.inside?.secondMinutes??120}"></label>
   <label>3ª ligação · intervalo<input name="third" type="number" min="1" max="2400" value="${settings.inside?.thirdDays??settings.inside?.thirdMinutes??''}"></label>
   ${select('thirdUnit','Unidade da terceira ligação',[['minutes','Minutos úteis'],['days','Dias corridos (até 90), com ajuste para a próxima abertura']],settings.inside?.thirdDays?'days':'minutes')}</div>
   <label>ID de mídia do vídeo no WhatsApp Cloud (opcional)<input name="video" inputmode="numeric" pattern="[0-9]{5,40}" value="${esc(settings.inside?.video||'')}"></label>
   <p>Com ID preenchido, registrar “Sem resposta” nas duas primeiras ligações envia o vídeo pela Meta dentro da janela de 24 horas.</p>
   ${editor('agents','Agentes de IA por canal',settings.inside?.agents,agent)}
   <p>Um perfil por canal. O canal específico tem prioridade sobre Todos.</p>
   ${editor('rules','Automações comerciais',settings.inside?.rules,rule)}
   <p>Alertas imediatos aparecem no histórico. Alertas com prazo, de abertura ou sem resposta ficam na fila de tarefas. A abertura usa minutos úteis.</p>
   <button type="button" class="button" data-momento>Carregar perguntas da Empresa Momento</button>
   <p>Substitui as perguntas no formulário. Revise antes de salvar. Inclua CPF ou CNPJ somente quando necessário.</p></fieldset>
   <label class="sdr-check"><input name="always" type="checkbox"${settings.always?' checked':''}> Atender 24 horas, todos os dias</label>
   <div class="sdr-actions">${input('start','Início do atendimento',settings.start,'time')}${input('end','Fim do atendimento',settings.end,'time')}
   <label>Prazo para follow-up sem resposta (horas)<input type="number" name="followupHours" min="1" max="720" required value="${settings.followupHours}"></label>
   ${select('owner','Responsável padrão',[['','Sem responsável'],...members(id).filter(m=>m.role!=='reader').map(m=>[m.user_email,m.user_email])],settings.owner)}</div>
   <fieldset><legend>Dias de atendimento</legend><div class="sdr-actions">${days.map((day,i)=>`<label class="sdr-check"><input type="checkbox" name="days" value="${i}"${settings.days.includes(i)?' checked':''}> ${day}</label>`).join('')}</div></fieldset>
   ${area('knowledge','Base de conhecimento da empresa',settings.knowledge,false)}
   <details open><summary>Etapas</summary>${select('entry','Etapa para novos leads',stages.filter(s=>s.kind==='open').map(s=>[s.id,s.name]),settings.entry)}<div data-sdr-stages>${stageRows}</div><button type="button" class="button" data-add-stage>Adicionar etapa</button></details>
   <details><summary>Perguntas de qualificação</summary><div data-sdr-questions>${settings.questions.map(question).join('')}</div>
    <template data-question-template>${question({id:'',label:'',allowed:[],required:true})}</template><button type="button" class="button" data-add-question>Adicionar pergunta</button></details>
   <details><summary>Movimentações autorizadas</summary><div data-sdr-rules>${mapping(automaticEvents,settings.rules)}</div>
    <h3>Eventos confirmados pela equipe</h3><div data-sdr-trusted>${mapping(trustedEvents,settings.trusted)}</div></details>`+
    button('Salvar configuração'),'sdr-form sdr-config')}
  <p><a href="${esc(kanbanUrl({workspace:id,pipeline:settings.pipeline,visao:'lideranca'}))}">Editar prazos de primeiro contato, propostas e inatividade</a></p></section>`;
}
export function sdrLeadPanel(res,state,lead){
 const {id,timezone}=state.workspace,leadId=lead.lead_id;
 const sdr=leadSdrState(id,leadId);
 if(!sdr)return '';
 const read=readSdrSettings(id);
 const write=canWrite(state.workspace,lead);
 const back=state.inboxBack;
 const action=key=>sdrUrl(id,'lead/'+leadId+'/'+key,back?{caixa:'1',canal:back.canal,buscaCaixa:back.busca,pagina:back.pagina}:{});
 const messages=sdrMessages(id,leadId),answers=sdrAnswers(id,leadId),tasks=sdrTasks(id,leadId);
 const contacts=sdrContacts(id,leadId).filter(c=>c.enabled);
 const statuses={accepted:'Aceita pelo canal',sending:'Enviando',failed:'Recusada',uncertain:'Sem confirmação',received:'Recebida'};
 const links=sdrIdentityLinks(id,leadId,state.workspace.role==='sales'?state.workspace.email:null);
 return `<section class="sdr-lead"><h3>Atendimento nos canais</h3>
  <p>${sdr.opted_out_at?'Cliente pediu para interromper o contato.':sdr.mode==='human'?'Atendimento humano':'SDR ativo para o lead'}</p>
  ${sdr.summary?`<p class="kb-pre">${esc(sdr.summary)}</p>`:''}
  ${write&&!sdr.opted_out_at?res.locals.form(action('modo'),hidden('mode',sdr.mode==='human'?'sdr':'human')+
   button(sdr.mode==='human'?'Reativar SDR':'Assumir atendimento'),'sdr-actions'):''}
  <h4>Qualificação</h4>${answers.length?`<ul>${answers.map(a=>`<li>${esc(read?.questions.find(q=>q.id===a.field)?.label||a.field)} ${esc(a.value)}
   ${messages.some(m=>m.id===a.message_id)?`<a href="#sdr-msg-${a.message_id}">Mensagem ${a.message_id}</a>`:`(mensagem ${a.message_id})`}</li>`).join('')}</ul>`:'<p class="muted">Sem respostas registradas.</p>'}
  <h4>Tarefas</h4>${tasks.length?`<ul class="kb-timeline">${tasks.map(t=>`<li>${esc(t.title)} · ${esc(stamp(t.due_at,timezone))}
   ${t.completed_at?' · Concluída':write?res.locals.form(action('tarefa'),hidden('task',t.id)+(t.dedup_key.startsWith('call:')?
   '<button class="button" name="outcome" value="answered">Atendeu</button><button class="button" name="outcome" value="missed">Sem resposta</button><button class="button" name="outcome" value="cancel">Cancelar</button>':button('Concluir')),'sdr-actions'):''}</li>`).join('')}</ul>`:'<p class="muted">Sem tarefas.</p>'}
  ${write&&!sdr.opted_out_at?contacts.map(c=>messageForm(res,c,action)).join(''):''}
  ${write?`<details><summary>Confirmar evento comercial</summary>${res.locals.form(action('evento'),hidden('version',lead.version)+
    select('event','Evento',Object.entries(trustedEvents),'meeting')+area('note','Evidência ou referência')+
    input('appointment','Data e hora da reunião','','datetime-local',false)+input('reason','Motivo da perda','','text',false)+
    input('final','Valor final em reais','','text',false)+input('closed_on','Data de fechamento','','date',false)+button('Registrar e mover'),'kb-form')}</details>`:''}
  ${write?`<details><summary>Vincular outra conversa da mesma pessoa</summary>${res.locals.form(action('identidade'),
   input('related','Código do outro lead')+area('note','Como confirmou a identidade?')+button('Confirmar identidade'),'kb-form')}<p>Identificador deste lead <code>${esc(leadId)}</code></p></details>`:''}
  ${links.length?`<ul>${links.map(l=>`<li><a href="${esc(kanbanUrl({workspace:id,pipeline:lead.pipeline_id,lead:l.lead_id}))}">Abrir conversa vinculada</a> · ${esc(l.note)}</li>`).join('')}</ul>`:''}
  <h4>Mensagens recentes</h4><ol class="kb-timeline">${messages.map(m=>`<li id="sdr-msg-${m.id}"><strong>${m.direction==='in'?'Cliente':esc(m.actor)} · ${esc(labels[m.platform])}</strong>
   <span>${esc(stamp(m.occurred_at,timezone))} · ${esc(statuses[m.status])}</span><p class="kb-pre">${esc(m.body)}</p></li>`).join('')}</ol></section>`;
}
function messageForm(res,c,action){
 const identifiers=hidden('channel',c.channel_id)+hidden('recipient',c.external_id);
 const confirm='<label class="sdr-check"><input name="confirm" value="yes" type="checkbox" required> Revisei a mensagem e confirmo o envio.</label>';
 return `<details><summary>Responder por ${esc(c.label)}</summary>
  ${res.locals.form(action('mensagem'),identifiers+hidden('nonce',randomUUID())+area('text','Mensagem')+confirm+button('Enviar mensagem'),'kb-form')}
  ${c.platform==='whatsapp'?`<details><summary>Enviar modelo aprovado</summary>
    ${res.locals.form(action('autorizacao'),identifiers+area('note','Evidência de autorização do contato')+button('Registrar autorização'),'kb-form')}
    ${res.locals.form(action('mensagem'),identifiers+hidden('nonce',randomUUID())+input('template','Nome do modelo')+
     input('language','Idioma','pt_BR')+confirm+button('Enviar modelo'),'kb-form')}</details>`:''}</details>`;
}

export const sdrMetricsLimit=rateLimit({windowMs:60000,limit:6});
export async function sdrMetricsPage(req,res,settings,explain=false){
 const {id,timezone}=req.crmWorkspace;
 if(!settings)return page(req,res,'Indicadores do SDR','<p>Instale o modelo na configuração do SDR.</p>');
 const day=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:'';
 const start=day(req.query.inicio)||localDay(Date.now()-30*86400000,timezone);
 const end=day(req.query.fim)||localDay(Date.now(),timezone);
 const channel=Object.hasOwn(labels,req.query.canal)?req.query.canal:'';
 const seller=members(id).find(m=>m.user_email===req.query.vendedor)?.user_email||'';
 const stages=sdrStages(id,settings.pipeline);
 const stage=stages.find(s=>s.id===req.query.etapa)?.id||'';
 const rows=all(`SELECT l.created,l.data,p.lead_id,p.owner_email,p.stage_id,p.proposal_at,
  EXISTS(SELECT 1 FROM crm_sdr_messages m WHERE m.workspace_id=p.workspace_id AND m.lead_id=p.lead_id AND m.direction='out' AND m.status='accepted' AND m.actor='SDR STAR 90') ai,
  (SELECT json_group_array(json_array(json_extract(e.data,'$.fromId'),json_extract(e.data,'$.toId'))) FROM crm_lead_events e WHERE e.workspace_id=p.workspace_id AND e.lead_id=p.lead_id AND e.kind='stage') departed,
  (SELECT COUNT(*) FROM crm_sdr_tasks t WHERE t.workspace_id=p.workspace_id AND t.lead_id=p.lead_id AND completed_at IS NULL AND due_at<?) overdue,
  EXISTS(SELECT 1 FROM crm_lead_events e WHERE e.workspace_id=p.workspace_id AND e.lead_id=p.lead_id AND json_extract(e.data,'$.outcome')='answered') contacted,
  s.first_reply_at,s.qualified_at,s.booked_at
  FROM crm_sdr_state s JOIN crm_lead_pipeline p ON p.workspace_id=s.workspace_id AND p.lead_id=s.lead_id
  JOIN leads l ON l.id=p.lead_id WHERE s.workspace_id=? AND p.pipeline_id=? AND (?='' OR p.owner_email=?)
  AND (?='' OR json_extract(l.data,'$.source')=?) ORDER BY l.created DESC`,Date.now(),id,settings.pipeline,seller,seller,channel,channel)
  .filter(r=>{const date=localDay(instant(r.created),timezone);return (!stage||stage===r.stage_id)&&date>=start&&date<=end;});
 const qualified=rows.filter(r=>r.qualified_at),booked=qualified.filter(r=>r.booked_at),replies=rows.filter(r=>r.first_reply_at);
 const minutes=replies.length?Math.round(replies.reduce((sum,r)=>sum+Math.max(0,r.first_reply_at-instant(r.created)),0)/replies.length/60000):null;
 const percent=(a,b)=>b?new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:1}).format(a/b):'Sem base';
 const totals=all('SELECT metric,SUM(units) AS total FROM crm_sdr_usage WHERE workspace_id=? AND day BETWEEN ? AND ? GROUP BY metric',id,start,end);
 const filters={inicio:start,fim:end,canal:channel,vendedor:seller,etapa:stage};
 const interpretation=explain?await askCommercialAi('Explique os indicadores calculados em até três frases. Distinga o número de leads com resposta da base total. Aponte dados insuficientes quando aplicável. Não calcule números novos.',
  {primeiraRespostaMinutos:minutes,total:rows.length,comResposta:replies.length,qualificados:qualified.length,agendados:booked.length,
   taxaQualificacao:percent(qualified.length,rows.length),taxaAgendamento:percent(booked.length,qualified.length)},
  ({tokens})=>{usage(id,'ai_requests');usage(id,'ai_tokens',tokens);}):'';
 if(explain&&!members(id).some(m=>m.user_email===req.user.email&&manager(m.role)))return res.sendStatus(403);
 const aiSection=res.locals.form(sdrUrl(id,'indicadores',filters),button('Explicar indicadores com IA'),'sdr-actions')+
  (explain?`<p role="status">${esc(interpretation||'IA indisponível. Os totais calculados no CRM estão acima.')}</p>`:'');
 const exits=rows.map(r=>JSON.parse(r.departed));
 const destinations=new Map(stages.map(s=>[s.id,s]));
 const transitions=stages.filter(s=>s.kind==='open').map(s=>{
  const left=exits.filter(history=>history.some(([from,to])=>{
   const dest=destinations.get(to);
   return from===s.id&&(dest?.kind==='won'||dest?.kind==='open'&&dest.position>s.position&&to!=='nurture');
  })).length;
  const visited=rows.filter((r,i)=>exits[i].some(([from])=>from===s.id)||r.stage_id===s.id).length;
  return `<li>${esc(s.name)} · ${left} de ${visited} · ${percent(left,visited)}</li>`;
 });
 const won=new Set(stages.filter(s=>s.kind==='won').map(s=>s.id));
 const breakdown=(title,key)=>`<h3>${title}</h3><ul>${Object.entries(Object.groupBy(rows,key)).map(([name,group])=>
  `<li>${esc(name)} · ${group.length} leads · ${group.filter(r=>r.qualified_at).length} MQL · ${percent(group.filter(r=>won.has(r.stage_id)).length,group.length)} em venda ganha</li>`).join('')||'<li>Sem dados</li>'}</ul>`;
 const metrics={ai_requests:'Chamadas de IA',ai_tokens:'Tokens de IA',message_attempts:'Tentativas de envio',messages_sent:'Mensagens aceitas',messages_received:'Mensagens recebidas'};
 page(req,res,'Indicadores do SDR',`<form method="get" class="sdr-actions">${hidden('workspace',id)}
  ${input('inicio','Entrada a partir de',start,'date')}${input('fim','Entrada até',end,'date')}
  ${select('canal','Canal',[['','Todos'],...Object.entries(labels)],channel)}
  ${select('etapa','Etapa',[['','Todas'],...stages.map(s=>[s.id,s.name])],stage)}
  ${select('vendedor','Responsável',[['','Todos'],...members(id).map(m=>[m.user_email,m.user_email])],seller)}${button('Aplicar filtros')}</form>
  <dl class="panel admin-panel sdr-stats"><div><dt>Tempo médio de primeira resposta</dt><dd>${minutes===null?'Sem resposta':minutes+' min'}</dd><small>${replies.length} leads com resposta</small></div>
  <div><dt>Taxa de qualificação</dt><dd>${percent(qualified.length,rows.length)}</dd><small>${qualified.length} de ${rows.length} leads</small></div>
  <div><dt>Taxa de agendamento</dt><dd>${percent(booked.length,qualified.length)}</dd><small>${booked.length} de ${qualified.length} qualificados</small></div></dl>
  <dl class="panel admin-panel sdr-stats">${Object.entries({
   'Leads':rows.length,'Atendidos pela IA':rows.filter(r=>r.ai).length,'Sem primeira resposta registrada':rows.length-replies.length,'Propostas':rows.filter(r=>r.proposal_at).length,
   'Vendas':rows.filter(r=>stages.some(s=>s.id===r.stage_id&&s.kind==='won')).length,
   'Tarefas vencidas':rows.reduce((a,r)=>a+r.overdue,0),'Contato telefônico entre MQLs':percent(qualified.filter(r=>r.contacted).length,qualified.length)
  }).map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
  <section class="panel admin-panel"><h3>Conversão por etapa · avanço ou venda entre os leads que passaram pela etapa</h3><ul>${transitions.join('')}</ul>${breakdown('Desempenho por vendedor',r=>r.owner_email||'Sem responsável')}
  ${breakdown('Conversão por origem',r=>JSON.parse(r.data).source||'Sem origem')}</section>
  ${aiSection}
  <section class="panel admin-panel"><h2>Prioridades e gargalos</h2>
   <p><a href="${esc(kanbanUrl({workspace:id,pipeline:settings.pipeline,visao:'lideranca',vendedor:seller,origem:channel,inicio:start,fim:end}))}">Abrir alertas no Kanban</a></p></section>
  <section class="panel admin-panel"><h2>Consumo da empresa</h2><p class="muted">Totais do workspace no período, em UTC.</p>
   <ul>${totals.map(u=>`<li>${esc(metrics[u.metric]||u.metric)} · ${u.total}</li>`).join('')||'<li>Sem consumo registrado.</li>'}</ul></section>
  <section class="panel admin-panel"><h2>Leads que compõem os indicadores</h2><ul>${rows.map(r=>`<li>
   <a href="${esc(kanbanUrl({workspace:id,pipeline:settings.pipeline,lead:r.lead_id}))}">${esc(JSON.parse(r.data).name)}</a>
   · ${r.booked_at?'Agendamento registrado':r.qualified_at?'Qualificado':r.first_reply_at?'Respondido':'Aguardando resposta'}</li>`).join('')||'<li>Sem leads no período.</li>'}</ul></section>`);
}
