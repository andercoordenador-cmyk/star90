import {get} from './db.js';
import {esc} from './view.js';

export function intakeAiPanel(leadId){
 const job=get("SELECT status,data FROM jobs WHERE id=? AND kind='leadAi'",'lead-ai:'+leadId);
 if(job?.status==='pending')return '<p class="muted" role="status">Triagem por IA em processamento.</p>';
 if(job?.status==='failed')return '<p class="muted">A triagem por IA está indisponível. O atendimento manual continua disponível.</p>';
 if(job?.status!=='done')return '';
 const {interest,summary,draft}=JSON.parse(job.data);
 return `<section aria-label="Triagem por IA"><h3>Triagem por IA</h3>
  <p><strong>Interesse sugerido</strong> · ${esc(interest)}</p>
  <p class="admin-message kb-pre">${esc(summary)}</p>
  <label>Rascunho para revisar e copiar<textarea rows="6">${esc(draft)}</textarea></label></section>`;
}
