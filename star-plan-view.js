import {createHash} from 'node:crypto';
import {all,run} from './db.js';
import {plan} from './star-plan.js';
import {esc,button} from './view.js';

const allowed=([w,c])=>process.env.PILOT_ONLY==='1'&&w==='am-consultoria'&&c==='star90';
const digest=p=>createHash('sha256').update(JSON.stringify(p)).digest('hex');
const words=s=>new Set(s.toLowerCase().match(/[a-zà-ú]{5,}/gu)||[]);
export function overlaps(items){
 const sets=items.map(p=>words(p.title+' '+p.caption+' '+p.script));
 return sets.map((s,i)=>sets.flatMap((other,j)=>{
  if(j>=i)return [];
  const common=[...s].filter(w=>other.has(w));
  return common.length>=3&&common.length/Math.min(s.size,other.size)>=0.35?[items[j].title]:[];
 }));
}
export function decidePlan(scope,b){
 if(!allowed(scope)||!plan.some(p=>digest(p)===b.id))return false;
 const [w,c,actor]=scope;
 if(b.operation==='plan-approve'&&b.confirm==='yes')
  run('INSERT OR IGNORE INTO star_plan_reviews VALUES(?,?,?,?,?)',w,c,b.id,actor,Date.now());
 else if(b.operation==='plan-reset')run('DELETE FROM star_plan_reviews WHERE workspace_id=? AND company_id=? AND digest=?',w,c,b.id);
 else return false;
 return true;
}
export function planView(scope,submit){
 if(!allowed(scope))return '';
 const approved=new Set(all('SELECT digest FROM star_plan_reviews WHERE workspace_id=? AND company_id=?',scope[0],scope[1]).map(r=>r.digest));
 const similar=overlaps(plan);
 const count=plan.filter(p=>approved.has(digest(p))).length;
 return `<details id="plano" open><summary>Plano STAR 90 · 24/12/2026 a 22/01/2027 · ${count}/30 aprovados</summary>
 <p>7 Reels · 5 carrosséis · 3 imagens · 15 Stories. Datas sugeridas. A aprovação vale só para o texto e não agenda nem publica a peça.</p>
 <p>O histórico repetia cobranças de propostas e dependência do dono. Este ciclo alterna margem, atendimento, carteira e método. Os avisos comparam palavras entre os rascunhos.</p>
 ${plan.map((p,i)=>{
 const id=digest(p),ok=approved.has(id);
 return `<details id="dia-${i+1}"><summary>${p.date.slice(5).split('-').reverse().join('/')} · ${p.format} · ${esc(p.title)} · ${ok?'Aprovado':'Rascunho'}</summary>
 <p>${p.pillar} · ${p.format==='Carrossel'?'Telas':p.format==='Reel'?'Roteiro':'Direção e texto'}</p>
 <ol>${p.script.split(' | ').map(s=>'<li>'+esc(s)+'</li>').join('')}</ol>
 ${p.caption?'<strong>Legenda</strong><p>'+esc(p.caption)+'</p>':''}
 ${similar[i].length?'<p>Confira possível repetição com '+esc(similar[i].join(' · '))+'</p>':''}
 <p><a href="/admin/agentes/marketing/estudio?workspace=am-consultoria&amp;company=star90&amp;day=${i+1}">Ver arte e editar no Estúdio Criativo</a></p>
 ${ok?submit('plan-reset',button('Voltar a rascunho'),id):submit('plan-approve','<label><input name="confirm" type="checkbox" required value="yes"> Revisei o texto desta peça</label>'+button('Aprovar texto'),id)}</details>`;
 }).join('')}</details>`;
}
