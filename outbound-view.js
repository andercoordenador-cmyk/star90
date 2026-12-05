import {area,button,esc,input} from './view.js';
import {localDate} from './method.js';
import {priority,safeUrl} from './outbound-research.js';
import {suggestedCnpjContact} from './outbound-cnpj-catalog.js';

export const channels={email:'E-mail',whatsapp:'WhatsApp',telefone:'Telefone',formulario:'Formulário',outro:'Outro'};
export const outcomes={sem_resposta:'Sem resposta',respondeu:'Respondeu',diagnostico:'Diagnóstico agendado',sem_interesse:'Sem interesse'};
const unknown=value=>esc(value||'A confirmar');
const optional=(name,label,value='',type='text')=>input(name,label,value,type,false);
const hidden=(name,value)=>`<input type="hidden" name="${esc(name)}" value="${esc(value)}">`;
const link=(url,label)=>safeUrl(url)?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`:'';
const select=(name,label,choices)=>`<label>${esc(label)}<select name="${esc(name)}" required>
 <option value="">Selecione</option>${Object.entries(choices).map(([value,text])=>`<option value="${esc(value)}">${esc(text)}</option>`).join('')}</select></label>`;
const contactChannel=data=>data.email?esc(data.email):link(data.channelUrl,'Abrir canal comercial')||'A confirmar';

function fields(data,channelId=''){
 return `<div class="outbound-fields">
  ${optional('name','Empresa',data.name)}${optional('industry','Segmento da empresa',data.industry)}
  ${optional('region','Cidade/UF da empresa',data.region)}${optional('site','Site da empresa',data.site,'url')}
  ${optional('source','URL da fonte pública',data.discoverySource||data.source,'url')}
  <div${channelId?` id="${esc(channelId)}"`:''}>${optional('email','E-mail comercial publicado',data.email,'email')}</div>
  ${optional('channelUrl','Link comercial publicado',data.channelUrl,'url')}
  ${optional('contactSource','URL onde o contato foi publicado',data.contactSource,'url')}</div>`;
}

function shortcuts(query){
 return `<div class="inline">
  <a data-outbound-google href="https://www.google.com/${query?'search?q='+encodeURIComponent(query):''}" target="_blank" rel="noopener noreferrer">Buscar no Google</a>
  <a data-outbound-maps href="https://www.google.com/maps${query?'/search/?api=1&amp;query='+encodeURIComponent(query):''}" target="_blank" rel="noopener noreferrer">Abrir Google Maps</a></div>`;
}
const searchFields=filters=>`<div class="outbound-fields"><label>Segmento<input name="segment" list="outbound-segments" value="${esc(filters.segment)}" maxlength="100" required></label>
 <label>Cidade/UF<input name="region" placeholder="Ex. Curitiba/PR" value="${esc(filters.region)}" maxlength="100" required></label></div>
 <datalist id="outbound-segments"><option value="Distribuidoras de refrigeração"><option value="Distribuidoras técnicas"><option value="Serviços B2B"></datalist>`;

function finder(res,context){
 const {path,filters,prefill,available,webSearch,leadsLeft,coverage}=context;
 const single=!webSearch&&coverage?.sections.length===1?coverage.sections[0]:null;
 const region=single?single.city+'/'+single.state:'';
 const progress='<p class="outbound-progress" data-outbound-progress role="status" hidden><progress aria-label="Busca em andamento"></progress> Buscando empresas…</p>';
 const limitNotice=!leadsLeft?'<p class="muted">Você atingiu o limite de cadastros de hoje. As empresas já salvas continuam disponíveis.</p>':'';
 const cnpjResult=prefill.source?`<p>${link(prefill.source,'Fonte cadastral: '+prefill.sourceName)}</p>`:'';
 const search=single
  ?res.locals.form(path,`<h3>${esc(single.segment)} em ${esc(region)}</h3>
    <p>Adicione empresas à sua fila. Depois, escolha uma empresa para conferir o canal comercial e preparar a abordagem.</p>
    <p class="muted">Base da Receita Federal de ${esc(coverage.month)}</p>
    ${hidden('segment',single.segment)}${hidden('region',region)}
    <button class="button" type="submit"${leadsLeft?'':' disabled'}>Buscar empresas na base</button>${progress}${limitNotice}`,'panel outbound-search')
  :res.locals.form(path,`${searchFields(filters)}
    <div class="inline"><button class="button" type="submit"${available&&leadsLeft?'':' disabled'}>${coverage&&!webSearch?'Buscar na base de CNPJs':'Buscar e qualificar com IA'}</button>
    ${shortcuts([filters.segment,filters.region].filter(Boolean).join(' '))}</div>${progress}
    ${coverage?`<details><summary>Cobertura da base de CNPJs · ${esc(coverage.month)}</summary><ul class="list">${coverage.sections.map(row=>`<li><button class="link" type="button" data-catalog-segment="${esc(row.segment)}" data-catalog-region="${esc(row.city)}/${esc(row.state)}">${esc(row.segment)} · ${esc(row.city)}/${esc(row.state)}</button></li>`).join('')}</ul></details>`:''}
    ${available?'':'<p class="muted">Use os atalhos para encontrar empresas e cadastre as que quiser analisar.</p>'}${limitNotice}`,'panel outbound-search');
 return `<section aria-labelledby="outbound-find">
  <h2 id="outbound-find">Encontrar empresas</h2>
  ${search}
  ${single?`<details class="panel" data-outbound-web-links><summary>Pesquisar outro segmento ou cidade no Google</summary>
    <p class="muted">Use o Google ou o Maps para pesquisar fora da cobertura. Depois, adicione a empresa pelo cadastro manual.</p>
    ${searchFields({})}${shortcuts('')}</details>`:''}
  <details class="panel" id="cadastro-prospeccao"${prefill.cnpj?' open':''}>
   <summary>Cadastro manual e consulta por CNPJ</summary>
   <h3>Consultar por CNPJ</h3>
   ${res.locals.form(path+'/cnpj',`<div class="outbound-fields">${input('cnpj','CNPJ da empresa',prefill.cnpj)}</div>${button('Consultar CNPJ')}`,'')}
   ${cnpjResult}
   <h3>Cadastrar empresa ou informar uma fonte</h3>
   <p class="muted">Cole um link público ou informe o nome. Um trecho da fonte ajuda a IA a qualificar a empresa. Registre o canal comercial publicado na fonte.</p>
   ${res.locals.form(path+'/cadastrar',(prefill.source&&prefill.cnpj?hidden('cnpj',prefill.cnpj):'')+fields(prefill)+area('signal','Trecho da fonte ou sinal observado',prefill.signal,false)+optional('signalSource','URL do sinal',prefill.signalSource,'url')+button('Salvar e abrir ficha'),'')}
  </details>

 </section>`;
}

function list(context){
 const {selected,items,detailUrl,searchStatus}=context;
 const recent=new Set(searchStatus?.ids||[]);
 const hasChannel=row=>!row.opted_out&&Boolean(row.data.email||row.data.channelUrl||suggestedCnpjContact(row.data.cnpj));
 const ordered=[...items].sort((a,b)=>Number(hasChannel(b))-Number(hasChannel(a))||Number(recent.has(b.id))-Number(recent.has(a.id))||priority(b.data).score-priority(a.data).score);
 const status=searchStatus?`<p class="notice" role="status" id="outbound-search-summary">${searchStatus.added
  ?`${searchStatus.found} ${searchStatus.found===1?'resultado':'resultados'} da busca. ${searchStatus.added} ${searchStatus.added===1?'nova empresa salva':'novas empresas salvas'}.`
  :'Nenhuma empresa nova foi adicionada.'}
  ${searchStatus.source?`Base ${esc(searchStatus.source)} · ${esc(searchStatus.month)}.`:''}
  ${searchStatus.aiUnavailable?'Você pode qualificar as empresas manualmente.':''}</p>`:'';
 return `<section class="panel outbound-list" id="resultados" tabindex="-1" aria-labelledby="outbound-results"${status?' aria-describedby="outbound-search-summary"':''}>
  <h3 id="outbound-results">Empresas para analisar</h3>${status}
  ${ordered.length?`<p class="muted">Escolha uma empresa para abrir a ficha.</p><ul>${ordered.map(row=>`<li><a href="${esc(detailUrl(row.id))}"${row.id===selected?.id?' aria-current="true"':''}>
   <strong>${esc(row.data.name)}${row.data.registryMonth?'':' · '+(row.data.fit??priority(row.data).score)+'/10'}</strong>
   <span>${row.opted_out?'Descadastrado':row.approved_day?'Aprovado para envio manual':row.data.registryMonth?hasChannel(row)?'Canal comercial disponível':'Canal comercial a confirmar':'Aguardando aprovação humana'}</span></a></li>`).join('')}</ul>`:
   '<p class="muted">Após a primeira busca ou cadastro manual, as empresas aparecerão aqui.</p>'}</section>`;
}

function qualification(res,context){
 const {path,selected,history,day,entry,approvalsLeft,ai,draftBody,consentFooter}=context;
 if(!selected)return '';
 const row=selected,data=row.data,action=path+'/'+encodeURIComponent(row.id);
 if(row.opted_out)return `<div class="panel" id="qualificar"><h3>${esc(data.name)}</h3><p>Descadastrado. O contato foi retirado da fila.</p></div>`;
 const hasChannel=Boolean(data.email||data.channelUrl);
 const suggested=hasChannel?'':suggestedCnpjContact(data.cnpj);
 const search=new URLSearchParams({q:[data.name,data.region,data.cnpj,'contato site oficial'].filter(Boolean).join(' ')});
 const channelHelp=hasChannel?'':`<section id="encontrar-canal" class="outbound-channel-help"><h4>${suggested?'Canal público encontrado':'Encontre o canal da empresa'}</h4>
  ${suggested?`<p>${link(suggested,'Ver página oficial de contato')}</p>${res.locals.form(action+'/canal-publicado',button('Usar este canal'),'')}`:
   `<p>Confira o site da empresa. Se encontrar um formulário, WhatsApp comercial ou e-mail publicado, salve o canal e a fonte na ficha.</p>
    <div class="inline">${link('https://www.google.com/search?'+search,'Pesquisar contato da empresa')}<a href="#outbound-channel">Adicionar canal à ficha</a></div>`}</section>`;
 const revision=hidden('revision',row.revision);
 const body=draftBody(data);
 const draft=body?body+'\n\n'+consentFooter(row.id):'';
 const signalStatus=data.signal?data.signalVerified?'Fonte conferida':'A confirmar na fonte':'A confirmar';
 const note=data.evidence?`<section class="outbound-evidence"><h4>Trecho do resultado da busca</h4><p>${esc(data.evidence)}</p></section>`:'';
 const summary=`<div class="outbound-summary">
  <h3>${esc(data.name)}</h3>
  ${data.name===data.domain?'<p class="muted">Nome da empresa a confirmar.</p>':''}
  <p>${esc(priority(data).reason)}</p>
  ${data.registryMonth?`<p class="muted">Base cadastral da Receita Federal · ${esc(data.registryMonth)}. Confira a oferta da empresa e o canal antes de abordar.</p>`:''}
  <dl><div><dt>Segmento</dt><dd>${unknown(data.industry)}</dd></div><div><dt>Cidade/UF</dt><dd>${unknown(data.region)}</dd></div>
   ${data.cnpj?`<div><dt>CNPJ</dt><dd>${esc(data.cnpj)}</dd></div>`:''}
   <div><dt>Canal comercial</dt><dd>${contactChannel(data)}</dd></div><div><dt>Sinal observado</dt><dd>${signalStatus}</dd></div></dl>
  <p class="inline">${link(data.site,'Site')}${link(data.discoverySource,'Fonte da empresa')}${link(data.contactSource,'Fonte do contato')}${link(data.signalSource,'Fonte do sinal')}</p>
  ${note}</div>${channelHelp}`;
 const editor=`<details open><summary>Editar ficha e rascunho</summary>
  ${res.locals.form(action+'/editar',revision+fields(data,'outbound-channel')+area('matchReason','Motivo da aderência',data.matchReason||data.justification,false)+
   area('signal','Sinal observado',data.signal||data.fact,false)+optional('signalSource','URL da fonte do sinal',data.signalSource,'url')+
   `<label class="check"><input type="checkbox" name="signalVerified" value="1"${data.signalVerified?' checked':''}>Conferi o sinal na fonte</label>`+
   optional('hypothesis','Hipótese comercial em forma de pergunta',data.hypothesis)+optional('role','Cargo do decisor a procurar',data.role)+
   optional('nextAction','Próxima ação',data.nextAction)+area('draft','Rascunho de primeiro contato',body,false)+
   '<p class="muted">Alterar o rascunho ou o canal exige nova aprovação. O link de descadastro é incluído na cópia.</p>'+button('Salvar ficha'),'')}</details>`;
 const generate=ai?res.locals.form(action+'/qualificar',revision+button(data.registryMonth?'Gerar sugestões com OpenAI':'Gerar sugestões com IA'),'outbound-ai-form'):
  '<p class="muted">IA indisponível. Você pode preencher a ficha e o rascunho manualmente.</p>';
 const review=`<details${row.approved_day?' open':''}><summary>Ver rascunho</summary>
  ${draft?`<textarea id="outbound-copy" aria-label="Rascunho para envio manual" readonly rows="7">${esc(draft)}</textarea>`:'<p>A confirmar. Preencha o rascunho na ficha.</p>'}
  ${row.approved_day?`<p>Aprovado para envio manual</p><button class="button" type="button" data-copy="outbound-copy"
   data-copy-success="Rascunho copiado." data-copy-failure="Selecione e copie a mensagem no campo acima.">Copiar rascunho</button><p role="status"></p>`:
   res.locals.form(action+'/aprovar',revision+`<button class="button"${draft&&(data.email||data.channelUrl)&&approvalsLeft?'':' disabled'}>Aprovar para envio manual</button>`,'')}
  ${!hasChannel?'<p><a href="#encontrar-canal">Encontre e salve o canal comercial para aprovar.</a></p>':''}</details>`;
 const followup=`<section class="panel"><h3>Contato e retorno</h3>
  ${row.followup_day?`<p>Retorno agendado para ${localDate(row.followup_day)}.</p>`:''}
  <div class="outbound-fields outbound-actions">
  ${res.locals.form(action+'/contato',hidden('entry',entry)+input('day','Data do contato',day,'date')+select('channel','Canal',channels)+
   select('outcome','Resultado',outcomes)+button('Registrar contato'),'')}
  ${res.locals.form(action+'/retorno',input('day','Data do retorno',row.followup_day||day,'date')+button('Agendar retorno'),'')}
  </div>
  ${history.length?`<h4>Histórico de contatos</h4><ul class="list">${history.map(item=>`<li>${localDate(item.day)} · ${channels[item.channel]} · ${outcomes[item.outcome]}</li>`).join('')}</ul>`:''}</section>`;
 return `<div class="outbound-detail" id="qualificar"><section class="panel">${summary}
  <dl class="outbound-advice"><div><dt>Por que abordar</dt><dd>${unknown(data.matchReason||data.justification)}</dd></div>
  <div><dt>Pergunta a validar</dt><dd>${unknown(data.hypothesis)}</dd></div>
  <div><dt>Cargo do decisor</dt><dd>${unknown(data.role)}</dd></div>
  <div><dt>Próxima ação</dt><dd>${unknown(data.nextAction)}</dd></div></dl>
  ${generate}${editor}${review}</section>${followup}</div>`;
}

function contacts({queue,day,stats,detailUrl}){
 const due=queue.filter(row=>row.followup_day).sort((a,b)=>a.followup_day.localeCompare(b.followup_day));
 const first=queue.filter(row=>!row.followup_day).sort((a,b)=>priority(b.data).score-priority(a.data).score);
 const groups=[
  ['Retornos vencidos',due.filter(row=>row.followup_day<day)],
  ['Retornos do dia',due.filter(row=>row.followup_day===day)],
  ['Primeiro contato',first],
  ['Próximos retornos',due.filter(row=>row.followup_day>day)]
 ];
 return `<section class="panel outbound-contacts" aria-labelledby="outbound-today"><h2 id="outbound-today">Contatos de hoje</h2>
  <dl class="outbound-metrics"><div><dt>Abordagens registradas</dt><dd>${stats.contacts}</dd></div>
   <div><dt>Respostas</dt><dd>${stats.replies}</dd></div><div><dt>Diagnósticos agendados</dt><dd>${stats.diagnoses}</dd></div></dl>
  ${groups.map(([label,rows])=>`<section><h3>${label} <span class="muted">(${rows.length})</span></h3>
   ${rows.length?`<ul class="list">${rows.map(row=>`<li><a href="${esc(detailUrl(row.id))}">${esc(row.data.name)}</a>
    ${row.followup_day?`<span class="muted"> · ${localDate(row.followup_day)}</span>`:''}</li>`).join('')}</ul>`:'<p class="muted">Nenhuma empresa nesta fila.</p>'}</section>`).join('')}
 </section>`;
}

export function renderOutbound(res,context){
 return `<link rel="stylesheet" href="/outbound.css?v=3"><script src="/outbound.js?v=4" defer></script>
  <section class="admin-content"><div class="wrap outbound-workspace"><h1>Prospecção ativa</h1>
   <dl class="outbound-metrics"><div><dt>Cadastros restantes hoje</dt><dd>${context.leadsLeft}</dd></div>
    <div><dt>Aprovações de mensagens restantes hoje</dt><dd>${context.approvalsLeft}</dd></div></dl>
   ${finder(res,context)}
   <section aria-labelledby="outbound-qualify"><h2 id="outbound-qualify">Qualificar oportunidade</h2>
    <div class="outbound-grid">${list(context)}${qualification(res,context)}</div></section>
   ${contacts(context)}</div></section>`;
}
