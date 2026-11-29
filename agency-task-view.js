import {esc} from './view.js';
import {renderAgencyResult} from './agency-result-view.js';

export const taskTabs={
 geral:'Visão geral',execucao:'Execução',resultados:'Resultados',arquivos:'Arquivos',historico:'Histórico'
};
const states={
 queued:['Na fila','A tarefa foi recebida e aguarda o agente.'],
 running:['Em execução','O agente está processando as instruções.'],
 review:['Concluída','O resultado está disponível para consulta.'],
 done:['Concluída','O resultado está disponível para consulta.'],
 rejected:['Reprovada','O resultado recebeu uma reprovação na revisão anterior.'],
 error:['Erro','A execução não terminou. Abra o histórico para conferir os registros disponíveis.'],
 cancelled:['Cancelada','A tarefa foi interrompida.']
};
export const taskPending=status=>status==='queued'||status==='running';
export const taskStatus=status=>states[status][0];
export const taskProgress=status=>status==='queued'?'1 de 3 etapas':status==='running'?'2 de 3 etapas':
 ['done','review','rejected'].includes(status)?'3 de 3 etapas':'Interrompido';
const anchor=(url,label,style='')=>`<a href="${esc(url)}"${style?` class="${style}"`:''}>${esc(label)}</a>`;
const panel=(title,body)=>`<section class="agency-task-panel"><h2>${esc(title)}</h2>${body}</section>`;
const text=(value)=>`<p class="agency-task-text">${esc(value)}</p>`;
const blank=label=>`<p class="agency-task-empty">${esc(label)}</p>`;
export const taskDateTime=(value,timezone)=>value?new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium',timeStyle:'short',timeZone:timezone}).format(value):'';
const duration=(task)=>{
 if(!task.started_at||taskPending(task.status))return '—';
 const seconds=Math.max(0,Math.floor((task.updated_at-task.started_at)/1000));
 return seconds<60?seconds+' s':Math.floor(seconds/60)+' min '+seconds%60+' s';
};

export function renderAgencyTask(res,{task,workspace,tab,urls}){
 const current=states[task.status];
 const pending=taskPending(task.status);
 const statusAttrs=pending?` data-agency-status="${esc(urls.status)}"`:'';
 const progress=taskProgress(task.status);
 const stamp=value=>taskDateTime(value,workspace.timezone);
 const finalStatus=pending?'Pendente':current[0];
 const completed=['done','review','rejected'].includes(task.status);
 const stages=[
  ['Registrada na fila','Concluída',task.created_at],
  ['Processamento pelo agente',task.status==='queued'?'Pendente':task.status==='running'?'Iniciada':completed?'Concluída':
   task.started_at||task.attempts?'Interrompida':'Não iniciada',task.started_at],
  ['Entrega do resultado',finalStatus,pending?null:task.updated_at]
 ];
 const overview=
  panel('Objetivo e instruções',text(task.prompt)+
   (task.instructions?`<details><summary>Instruções da empresa</summary>${text(task.instructions)}</details>`:''))+
  panel('Resultado esperado',blank('Entrega interna de texto conforme as instruções da tarefa.')+
   (task.has_result?anchor(urls.tab('resultados'),'Ver resultado','agency-task-link'):blank(current[1])));
 const execution=()=>panel('Etapas da execução',`<ol class="agency-task-timeline">${stages.map(([label,state,time],index)=>
  `<li><div><strong>${esc(label)}</strong><span${index===1?' data-agency-processing':''}>${esc(task.name)} · ${esc(state)}</span></div>${index===1?`<time data-agency-started>${esc(stamp(time))}</time>`:time?`<time>${esc(stamp(time))}</time>`:''}</li>`).join('')}</ol>`+
  (task.status==='error'?blank('Nenhum resultado foi salvo. O registro atual não indica a causa específica.'):''))+
  panel('Processamento',`<dl class="agency-task-facts"><div><dt>Tentativas</dt><dd>${task.attempts}</dd></div>
   <div><dt>Modelo</dt><dd>${esc(task.model||'—')}</dd></div><div><dt>Tokens de entrada</dt><dd>${task.input_tokens??'—'}</dd></div>
   <div><dt>Tokens de saída</dt><dd>${task.output_tokens??'—'}</dd></div></dl>`);
 const results=()=>task.result?`<section class="agency-task-panel agency-result"><header><h2>Entrega do agente</h2>
  ${anchor(urls.download,'Exportar Markdown','agency-task-link')}</header>
  <p class="agency-task-empty">Resposta gerada para consulta interna. Registros de execução estão na aba Histórico.</p>
  <div class="agency-result-body">${renderAgencyResult(task.result)}</div></section>`:panel('Resultados',blank(current[1]));
 const files=()=>panel('Arquivos',task.has_result?`<ul class="agency-task-files"><li><div><strong>Resultado em Markdown</strong>
   <span>Exportação da resposta armazenada</span></div>${anchor(urls.download,'Baixar .md','agency-task-link')}</li></ul>`:
  blank('Nenhum arquivo disponível para esta tarefa.'));
 const history=()=>panel('Histórico registrado',`<ol class="agency-task-timeline">
  <li><div><strong>Tarefa registrada</strong><span>${esc(task.actor)}</span></div><time>${esc(stamp(task.created_at))}</time></li>
  ${task.started_at?`<li><div><strong>Execução iniciada</strong><span>${esc(task.name)}</span></div><time>${esc(stamp(task.started_at))}</time></li>`:''}
  ${task.updated_at!==task.created_at&&!pending?`<li><div><strong>${esc(current[0])}</strong><span>${esc(task.reviewed_by||'Fila de execução')}</span></div>
   <time>${esc(stamp(task.updated_at))}</time></li>`:''}</ol>`);
 const renderTab={geral:()=>overview,execucao:execution,resultados:results,arquivos:files,historico:history};
 const tabs=Object.entries(taskTabs).map(([key,label])=>`<a href="${esc(urls.tab(key))}"${key===tab?' aria-current="page"':''}>${label}</a>`).join('');
 const details=[
  ['Agente',task.name],['Progresso',progress],['Tempo de execução',duration(task)],['Prioridade','Não definida']
 ].map(([label,value])=>`<div><dt>${esc(label)}</dt><dd${label==='Progresso'&&pending?' data-agency-progress':''}>${esc(value)}</dd></div>`).join('');
 const title=task.prompt.replace(/\s+/g,' ').trim();
 res.locals.page('Tarefa · '+task.name,`<link rel="stylesheet" href="/agency-result.css?v=1"><link rel="stylesheet" href="/agency-task.css?v=1">
  <script src="/agency-task-status.js?v=2" defer></script>
  <section class="admin-content agency-task"><div class="wrap">
   <nav class="agency-task-breadcrumb" aria-label="Caminho da tarefa">${anchor(urls.library,'Biblioteca de Agentes IA')}<span aria-hidden="true">/</span><span>Tarefa</span></nav>
   <header class="agency-task-header">
    <div><div class="agency-task-meta"><span class="agency-task-status" data-state="${esc(task.status)}" role="status"${statusAttrs}>${esc(current[0])}</span>
     <span>${esc(task.department||'Departamento não informado')}</span></div>
     <h1>${esc(title.length>105?title.slice(0,104).trimEnd()+'…':title)}</h1></div>
    <details class="agency-task-actions"><summary>Ações</summary><div>
     ${anchor(urls.library,'Voltar à biblioteca')}${anchor(urls.agent,'Abrir perfil do agente')}
     ${pending?res.locals.form(urls.task,'<button class="button" name="status" value="cancelled">Cancelar tarefa</button>',''):''}
    </div></details>
   </header>
   <dl class="agency-task-metrics">${details}</dl>
   <nav class="agency-task-tabs" aria-label="Seções da tarefa">${tabs}</nav>
   <div class="agency-task-layout"><div>${renderTab[tab]()}</div>
    <aside aria-label="Agente responsável">${panel('Agente responsável',`<div class="agency-task-agent"><span aria-hidden="true">${esc(task.avatar||'IA')}</span>
     <div><strong>${esc(task.name)}</strong><p>${esc(task.specialty||task.department||'')}</p></div></div>
     <dl class="agency-task-facts"><div><dt>Departamento</dt><dd>${esc(task.department||'—')}</dd></div>
     <div><dt>Workspace</dt><dd>${esc(workspace.name)}</dd></div></dl>
     ${anchor(urls.agent,'Ver perfil do agente','agency-task-link')}`)}</aside></div>
  </div></section>`);
}
