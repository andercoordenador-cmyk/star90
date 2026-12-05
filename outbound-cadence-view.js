import {esc,input} from './view.js';
import {cadenceStamp} from './outbound-cadence-time.js';
import {safeUrl} from './outbound-research.js';

const labels={pending:'Aguardando o primeiro envio',active:'Em andamento',paused:'Pausada',replied:'Respondeu',completed:'Concluída',ended:'Encerrada'};
const messageLabels={queued:'Mensagem na fila.',sending:'Enviando…',accepted:'Mensagem aceita pelo Resend. Aguardando confirmação.',
 uncertain:'Envio sem confirmação. A próxima consulta verifica o histórico do Resend.',failed:'Falha no envio.'};
const historyLabels={queued:'Fila',sending:'Enviando',accepted:'Aceita',sent:'Enviada',failed:'Falha',uncertain:'Sem confirmação',
 scheduled:'Agendada',paused:'Pausada',resumed:'Retomada',reply:'Resposta recebida',replied:'Cadência pausada',ended:'Encerrada'};
const hidden=(key,value)=>`<input type="hidden" name="${esc(key)}" value="${esc(value)}">`;
const actionButton=(action,label)=>`<button class="button" type="submit" name="action" value="${esc(action)}">${esc(label)}</button>`;
const subject='Diagnóstico comercial | AM Consultoria';

export function cadenceStatus(res,action,delivery){
 const {row,message,history,config,healthy,sameConnection,receivingError}=delivery;
 if(!row)return '';
 const pending=['pending','active'].includes(row.status);
 const messageStatus=messageLabels[message?.status]||'';
 const available=[];
 if(pending)available.push(['pausar','Pausar']);
 if(row.status==='paused')available.push(['retomar','Retomar']);
 if(['paused','replied','active','pending'].includes(row.status))available.push(['encerrar','Encerrar']);
 if(pending&&message?.status==='failed')available.push(['repetir','Tentar novamente']);
 if(['accepted','uncertain'].includes(message?.status))available.push(['consultar','Consultar status']);
 if(row.mode==='manual'&&row.status==='active'&&row.next_at<=Date.now())available.push(['manual','Registrar retorno manual enviado']);
 const wait=row.mode==='email'&&pending?(!config||!sameConnection?'Conexão do Resend pendente.':!healthy?'Recebimento de respostas ainda sem verificação recente. Os envios aguardam a conexão.':''):'';
 const next=pending&&row.next_at&&row.next_step>0&&message?.status!=='failed'
  ?`<p>${row.mode==='manual'?'Próximo retorno manual':'Próximo contato previsto'} em <strong>${cadenceStamp(row.next_at)}</strong> (Brasília).</p>`:'';
 const refresh=row.mode==='email'&&(['active','pending','paused'].includes(row.status)||['sending','accepted','uncertain'].includes(message?.status));
 return `<section class="outbound-cadence-state" aria-labelledby="cadence-state"${refresh?` data-cadence-state="${esc(action+'/status-cadencia')}"`:''}><h4 id="cadence-state">Cadência · ${labels[row.status]}</h4>
  <p role="status">${esc(messageStatus||(row.first_at&&row.mode==='email'?'Mensagem enviada com sucesso.':''))}</p>
  ${message?.error?`<p>${esc(message.error)}</p>`:''}${row.reason?`<p>${esc(row.reason)}</p>`:''}
  ${wait?`<p class="muted">${esc(wait)} ${esc(receivingError||'')}</p>`:''}${next}
  ${available.length?res.locals.form(action+'/cadencia',available.map(([value,label])=>actionButton(value,label)).join(''),'inline'):''}
  ${history.length?`<details${row.status==='replied'?' open':''}><summary>Histórico da cadência</summary><ul class="list">${history.map(item=>
   `<li><strong>${esc(historyLabels[item.kind]||item.kind)}</strong> · ${cadenceStamp(item.occurred_at)}<p class="document-note">${esc(item.note)}</p></li>`).join('')}</ul></details>`:''}
 </section>`;
}

export function renderCadence(res,{row,action,delivery,body,footer,approvalsLeft,channels}){
 const data=row.data;
 const automated=Boolean(delivery.config&&data.email);
 const hasChannel=Boolean(data.email||safeUrl(data.channelUrl));
 const manualHref=data.email?`mailto:${encodeURIComponent(data.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body+'\n\n'+footer)}`:safeUrl(data.channelUrl)?.href;
 const schedule=`<details class="outbound-cadence-schedule"><summary>Editar cadência padrão</summary>
  <div class="outbound-fields">${input('firstDays','Primeiro retorno em dias úteis','2','number')}
  ${input('secondDays','Segundo retorno em dias úteis','5','number')}
  ${input('localHour','Horário de Brasília (9 a 17 horas)','10','number')}</div></details>`;
 const manualChoice=data.email?'':`<label>Canal utilizado<select name="channel">
  ${Object.entries(channels).filter(([value])=>value!=='email').map(([value,label])=>`<option value="${esc(value)}">${esc(label)}</option>`).join('')}
 </select></label>`;
 const status=cadenceStatus(res,action,delivery);
 const revision=hidden('revision',row.revision);
 const active=delivery.row;
 const copy=body&&hasChannel?`<button class="button" type="button" data-cadence-copy>Copiar rascunho</button><p role="status" data-cadence-copy-status></p>`:'';
 const openManual=manualHref?`<a class="button" href="${esc(manualHref)}" data-cadence-external${data.email?'':' target="_blank" rel="noopener noreferrer"'}>Abrir para envio manual</a>`:'';
 const manual=hasChannel&&!automated&&!active?`<div class="outbound-manual-send">
  <p class="muted">${data.email?'Conexão pendente: envio e recebimento por e-mail no Resend.':'Esse canal abre em outro aplicativo.'}
  Envie por lá e registre a mensagem aqui para agendar lembretes de retorno manual.</p>
  <div class="inline">${openManual}${copy}</div>
  <details><summary>Registrar envio manual</summary>${manualChoice}
   <label class="check"><input type="checkbox" name="confirmed" value="yes">Confirmei o envio fora do STAR 90.</label>
   <button class="button" type="submit" name="mode" value="manual" formaction="${esc(action+'/iniciar-cadencia')}"${approvalsLeft||row.approved_day?'':' disabled'}>Registrar envio manual e agendar retornos</button></details></div>`:'';
 const send=automated&&!active?`<label>Como a empresa autorizou receber esses e-mails?${inputConsent()}</label>
  <button class="button" type="submit" name="mode" value="email" formaction="${esc(action+'/iniciar-cadencia')}" data-cadence-send${approvalsLeft||row.approved_day?'':' disabled'}>Enviar e iniciar cadência</button>
  <p class="muted">Ao enviar, você autoriza os dois retornos automáticos enquanto a empresa não responder.</p>`:'';
 const destination=data.email?esc(data.email):safeUrl(data.channelUrl)?`<a href="${esc(data.channelUrl)}" target="_blank" rel="noopener noreferrer">Abrir canal publicado</a>`:'Canal comercial ainda não cadastrado';
 const addChannel=hasChannel?'':`<details><summary>Adicionar canal comercial</summary><div class="outbound-fields">
  ${input('email','E-mail comercial publicado','','email',false)}${input('channelUrl','Link comercial publicado','','url',false)}
  ${input('contactSource','Fonte do contato publicado','','url',false)}</div>
  <button class="button" type="submit" formaction="${esc(action+'/canal')}">Salvar canal e rascunho</button></details>`;
 return `<details class="outbound-message-review" open><summary>Ver rascunho</summary>
  <p><strong>Destinatário</strong> · ${destination}</p>
  <p class="muted">${automated?'Envio por e-mail pelo Resend.':''} O link de descadastro será incluído na mensagem.</p>
  ${res.locals.form(action+'/rascunho',revision+`<input type="hidden" data-cadence-footer value="${esc(footer)}"><input type="hidden" data-cadence-recipient value="${esc(data.email||'')}">`+
   `<label>Mensagem<textarea name="draft" maxlength="1500" rows="6" required>${esc(body)}</textarea></label>
    <button class="admin-secondary" type="submit">Salvar rascunho</button>`+
   addChannel+(hasChannel&&!active?schedule:'')+send+manual+(active?`<div class="inline">${active.mode==='manual'&&active.status==='active'?openManual:''}${copy}</div>`:'')+
   '<p role="status" data-cadence-progress hidden></p>','outbound-cadence-compose')}
  ${status}</details>`;
}
const inputConsent=()=>'<input name="consent" type="text" maxlength="500" placeholder="Ex. solicitou receber contato por e-mail">';
