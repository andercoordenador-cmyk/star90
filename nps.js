import {all,get,run} from './db.js';
import {area,button,companyActivity,companyPage,esc} from './view.js';

const path='/pesquisa-nps';
const maxCommentLength=2000;
const question='De 0 a 10, qual a chance de você recomendar o STAR 90 a outra empresa?';

export function npsRoutes(client,adminProjects){
 client.get(path,(req,res)=>{
  const answer=req.clientPreview?null:get('SELECT score,comment FROM nps_responses WHERE project=? AND respondent=?',req.project.id,req.user.email);
  const options=Array.from({length:11},(_,score)=>`<option value="${score}"${score===answer?.score?' selected':''}>${score}</option>`).join('');
  const fields=`<label>${question}<select name="score" aria-describedby="nps-scale" required>
   <option value=""${answer?'':' selected'} disabled>Selecione uma nota</option>${options}</select></label>
   <p class="muted" id="nps-scale">0 significa que não recomendaria. 10 significa que recomendaria com certeza.</p>
   ${area('comment','O que motivou sua nota? (opcional)',answer?.comment,false)}
   <p class="muted">A equipe da AM Consultoria pode consultar sua avaliação. Você pode atualizá-la nesta página.</p>
   ${button(answer?'Atualizar avaliação':'Enviar avaliação')}`;
  res.locals.page('Pesquisa de satisfação',`<section class="admin-content"><div class="wrap narrow">
   <h1>Pesquisa de satisfação</h1><p>${esc(req.project.name)}</p>
   ${answer?'<p>Sua avaliação foi registrada.</p>':''}
   ${res.locals.form(req.root+path,fields)}
  </div></section>`);
 });
 client.post(path,(req,res)=>{
  const {score,comment=''}=req.body??{};
  const go=message=>res.locals.go(req.root+path,message);
  if(typeof score!=='string'||!/^(?:[0-9]|10)$/.test(score))return go('Escolha uma nota de 0 a 10.');
  if(typeof comment!=='string'||comment.trim().length>maxCommentLength)return go('O comentário pode ter até 2.000 caracteres.');
  run(`INSERT INTO nps_responses(project,respondent,score,comment) VALUES(?,?,?,?)
   ON CONFLICT(project,respondent) DO UPDATE SET score=excluded.score,comment=excluded.comment,updated_at=CURRENT_TIMESTAMP
   WHERE nps_responses.score<>excluded.score OR nps_responses.comment<>excluded.comment`,
   req.project.id,req.user.email,Number(score),comment.trim());
  return go('Avaliação salva. Obrigado pela resposta!');
 });
 adminProjects.get(path,(req,res)=>{
  const project=req.project.id;
  const {total,promoters,passives,detractors}=get(`SELECT count(*) AS total,
   count(CASE WHEN score>=9 THEN 1 END) AS promoters,
   count(CASE WHEN score BETWEEN 7 AND 8 THEN 1 END) AS passives,
   count(CASE WHEN score<=6 THEN 1 END) AS detractors FROM nps_responses WHERE project=?`,project);
  const nps=total?((promoters-detractors)*100/total).toLocaleString('pt-BR',{maximumFractionDigits:1}):'—';
  const comments=all(`SELECT score,comment,updated_at FROM nps_responses WHERE project=? AND comment<>''
   ORDER BY updated_at DESC,respondent`,project);
  const body=`<section class="panel" aria-labelledby="nps-results"><h2 id="nps-results">Pesquisa de satisfação</h2>
   <dl class="company-account-indicators nps-indicators">
    <div><dt>NPS da pesquisa</dt><dd>${nps}</dd></div><div><dt>Respostas</dt><dd>${total}</dd></div>
    <div><dt>Promotores (9–10)</dt><dd>${promoters}</dd></div><div><dt>Neutros (7–8)</dt><dd>${passives}</dd></div>
    <div><dt>Detratores (0–6)</dt><dd>${detractors}</dd></div>
   </dl>
   <p class="admin-meta">O cálculo usa a avaliação mais recente de cada pessoa nesta empresa.</p>
   ${total?'':'<p>Nenhuma avaliação recebida ainda.</p>'}</section>
   <section class="panel nps-comments"><h2>Comentários</h2>${comments.length?`
    ${comments.map(item=>`<article><h3>Nota ${item.score} de 10</h3><p class="admin-meta">${companyActivity(item.updated_at)}</p>
    <p class="document-note">${esc(item.comment)}</p></article>`).join('<hr>')}`:'<p>Nenhum comentário recebido.</p>'}</section>`;
  res.locals.page('Pesquisa de satisfação',companyPage(req,path,body));
 });
}
