import {all} from './db.js';
import {esc} from './view.js';
import {getSettings} from './radar.js';
import {sources} from './radar-sources.js';
import {agencyConfigured} from './agency-engine.js';

const states={running:'Em coleta',error:'Falha na coleta',partial:'Coleta parcial',done:'Concluída',cancelled:'Cancelada'};
export function radarView(scope,version,form,url,selected){
 if(!version)return {html:'<p>Salve o briefing para ativar o Radar de Tendências.</p>',objective:''};
 const cfg=getSettings(scope);
 const config=cfg?JSON.parse(cfg.config):{query:'',sources:[]};
 const rows=all('SELECT * FROM radar_runs WHERE workspace_id=? AND company_id=? ORDER BY day DESC LIMIT 7',scope[0],scope[1]);
 const options=Object.entries(sources).map(([key,name])=>{
  const disabled=key==='youtube'&&!process.env.YOUTUBE_API_KEY?.trim();
  return `<label><input type="checkbox" name="sources" value="${key}" ${disabled?'disabled':config.sources.includes(key)?'checked':''}> ${name}${disabled?' · sem chave':''}</label>`;
 }).join('');
 const seen=new Set();
 let objective='';
 const panels=rows.map((row,n)=>{
  const report=JSON.parse(row.report);
  const items=(report?.items||[]).map((item,i)=>{
   if(seen.has(item.link))return '';
   seen.add(item.link);
   const id=row.day+'-'+i;
   const matches=item.matches.map(a=>a.join(', ')||'sem correspondência');
   if(selected===id)objective='Crie uma abordagem original, sem copiar o material de referência. Valide os fatos antes de usar. Tema sugerido: '+(item.idea||item.title);
   const [r,f,p,a]=item.grades;
   return `<article><small>${sources[item.source]} · ${new Date(item.published).toLocaleDateString('pt-BR',{timeZone:report.zone})} · ${item.score}/20</small>
   <h3><a href="${esc(item.link)}" target="_blank" rel="noopener noreferrer">${esc(item.title)} ↗</a></h3>
   <p>Relevância ${r} · Atualidade ${f} · Potencial comercial ${p} · Aderência ${a}</p>
   <details><summary>Como foi avaliado</summary><p>Tema · ${esc(matches[0])}<br>Oferta e metas · ${esc(matches[1])}<br>Público e memória · ${esc(matches[2])}</p></details>
   ${item.idea?`<p>Hipótese da IA · ${esc(item.idea)}</p>`:''}
   ${agencyConfigured()?`<a href="${esc(url+'&idea='+id)}#criar">Usar como inspiração</a>`:''}</article>`;
  }).join('');
  const comparison=report?.comparison?.map(m=>esc(m.term)+' · '+m.before+'/'+m.base+' → '+m.count+'/'+m.total).join('<br>');
  const summary=report?Object.entries(report.counts).map(([k,v])=>sources[k]+' · '+(v??'indisponível')).join(' / '):'';
  return `<details ${n===0?'open':''}><summary>${row.day} · ${states[row.status]} · briefing v${row.version}</summary>
   <p>${esc(report?.query)} · ${esc(summary)}</p>
   ${comparison?'<p>Menções nos títulos de ontem e de hoje, por amostra. Não representam a rede inteira.</p><p>'+comparison+'</p>':''}
   ${report?.ai==='error'?'<p>Não foi possível gerar sugestões de IA.</p>':''}
   ${items||'<p>Sem novos sinais classificados nesta coleta.</p>'}</details>`;
 }).join('');
 const html=`<section id="radar"><h2>Radar de Tendências</h2>
 <p>STAR 90 Trend Intelligence · ${cfg?.enabled?'Ativo · coleta diária no fuso do workspace':'Pausado'}</p>
 ${process.env.PILOT_ONLY==='1'&&(!cfg||cfg.enabled)?form('<button class="button" name="action" value="scanRadar">'+(cfg?'Consultar agora':'Ativar e consultar Google Trends Brasil e Agência Brasil')+'</button>'):''}
 ${process.env.PILOT_ONLY==='1'?'<p>A coleta diária depende do servidor ativo. No plano gratuito, ele pode dormir por inatividade.</p>':''}
 <details ${cfg?'':'open'}><summary>Fontes e termos monitorados</summary>
 ${form(`<label>Termos públicos, hashtags ou concorrentes<input type="text" name="query" required minlength="3" maxlength="120" value="${esc(config.query)}"></label>
 ${options}<label><input type="checkbox" name="ai" value="yes" ${!agencyConfigured()?'disabled':config.ai?'checked':''}> Sugerir pautas com a Groq ${agencyConfigured()?'':'· sem chave'}</label>
 <p>Selecione apenas fontes autorizadas. O YouTube recebe os termos. A Groq recebe os termos e até três títulos se ativada. As alterações valem para a próxima coleta.</p>
 <button class="button" name="action" value="saveRadar">Ativar coleta diária</button>`)}
 </details>
 ${cfg?.enabled?form('<button class="button" name="action" value="pauseRadar">Pausar radar</button>'):''}
 <p>Notas de 0 a 5 por critério, calculadas por idade e palavras em comum. Notícias e vídeos recentes são sinais para investigar. O potencial comercial é uma hipótese.</p>
 ${panels||'<p>Nenhuma coleta registrada.</p>'}</section>`;
 return {html,objective};
}
