import {get,run} from './db.js';
import {button,esc,input} from './view.js';

const path='/materiais/disc';
const styles={
 D:['Dominância','Você tende a decidir, assumir a iniciativa e focar no resultado. Em uma negociação, combine prazos com quem vai executar.'],
 I:['Influência','Você tende a envolver pessoas e comunicar ideias com energia. Depois de mobilizar o time, registre os próximos passos.'],
 S:['Estabilidade','Você tende a ouvir, dar apoio e manter a continuidade. Ao cuidar do ritmo da equipe, sinalize cedo quando surgir um obstáculo.'],
 C:['Conformidade','Você tende a analisar informações e cuidar da qualidade. Ao revisar uma proposta, combine quais critérios bastam para decidir.']
};
const commercialGuidance={
 DI:[
  'Prospecção, negociação e fechamento',
  'Tomar a iniciativa e envolver pessoas na conversa pode ajudar você a abrir oportunidades, lidar com objeções e avançar para uma decisão.',
  'Escute o cliente antes de propor uma solução. Ao fim da conversa, confirme o próximo passo, o prazo e quem será responsável.',
  'Antes de apresentar a proposta, pergunte “Qual problema você precisa resolver primeiro?”'
 ],
 DS:[
  'Acompanhamento de oportunidades, negociação e gestão de carteira',
  'Tomar decisões e manter a continuidade pode ajudar você a destravar negociações e cumprir os combinados com o cliente.',
  'Ao assumir um compromisso, dê espaço para o cliente explicar o ritmo e os prazos de que precisa.',
  'Ao combinar o próximo passo, valide o prazo com o cliente e marque a data de retorno.'
 ],
 CD:[
  'Negociação técnica, elaboração de propostas e fechamento',
  'A iniciativa e a atenção aos critérios podem ajudar você a comparar cenários e conduzir decisões mais complexas.',
  'Na apresentação, destaque primeiro os pontos que afetam a decisão do cliente.',
  'Antes de detalhar a proposta, confirme quais critérios o cliente vai usar para decidir.'
 ],
 IS:[
  'Vendas consultivas, relacionamento e fidelização',
  'Envolver pessoas e ouvir com atenção pode ajudar você a identificar necessidades e ganhar a confiança do cliente ao longo do tempo.',
  'Transforme uma boa conversa em um avanço concreto com data combinada.',
  'No fim da reunião, pergunte “O que falta para avançarmos e quando podemos retomar?”'
 ],
 CI:[
  'Demonstrações, apresentação de propostas e vendas de soluções',
  'Comunicar ideias e analisar detalhes pode ajudar você a explicar soluções técnicas de forma acessível.',
  'Adapte o nível de detalhe ao que cada pessoa envolvida na compra precisa saber.',
  'Escolha um exemplo de uso ligado ao problema do cliente e mostre como avaliar o resultado.'
 ],
 CS:[
  'Vendas consultivas, acompanhamento de clientes e elaboração de propostas',
  'Ouvir com atenção e cuidar dos detalhes pode ajudar você a entender necessidades, preparar propostas claras e acompanhar os compromissos.',
  'Combine um prazo para avançar quando o cliente já tiver as informações de que precisa.',
  'Ao enviar uma proposta, destaque os pontos que respondem ao que você ouviu e marque a conversa de retorno.'
 ]
};
const guidanceFor=row=>commercialGuidance[[row.first_style,row.second_style].sort().join('')];
const codes=Object.keys(styles);
const questions=[
 ['Uma proposta importante está parada. Qual seria seu primeiro passo?', 'Decidir qual é a próxima ação e definir um prazo.', 'Conversar com as pessoas envolvidas para retomar o interesse.', 'Ajudar o time a retomar o fluxo já combinado.', 'Verificar o histórico e identificar o ponto em que a proposta parou.'],
 ['Ao organizar a semana comercial, o que mais orienta você?', 'O resultado mais urgente a alcançar.', 'As conversas que podem abrir novas oportunidades.', 'Um ritmo que a equipe consiga manter.', 'Dados confiáveis para priorizar as tarefas.'],
 ['Um cliente questiona a entrega. Como você tende a agir?', 'Definir rapidamente uma solução e um responsável.', 'Abrir a conversa para recuperar a confiança.', 'Ouvir com calma e acompanhar até a questão ser resolvida.', 'Revisar o combinado e confirmar os fatos antes de responder.'],
 ['Na chegada de uma pessoa nova, como você contribui?', 'Combino as primeiras metas e decisões que ela pode assumir.', 'Apresento a pessoa ao time e facilito as primeiras conversas.', 'Acompanho a adaptação e ofereço ajuda nas rotinas.', 'Organizo as orientações e os materiais de referência.'],
 ['Quando surge uma ideia para melhorar a rotina, o que você prefere?', 'Testar logo em pequena escala.', 'Apresentar a ideia e envolver outras pessoas.', 'Conversar com quem será afetado e planejar a transição.', 'Definir critérios para avaliar o teste.'],
 ['Em uma reunião com opiniões diferentes, qual é sua contribuição mais natural?', 'Conduzir a conversa para uma decisão.', 'Estimular a participação e aproximar as ideias.', 'Escutar os lados e buscar um acordo que o time sustente.', 'Comparar as propostas com base em critérios comuns.'],
 ['Uma meta mensal ficou distante. O que você faria primeiro?', 'Escolher uma prioridade e redistribuir as ações.', 'Reunir o time para recuperar o ânimo e trocar ideias.', 'Conversar individualmente para entender onde cada pessoa precisa de apoio.', 'Investigar os indicadores para localizar o gargalo.'],
 ['Antes de finalizar uma entrega, qual cuidado vem primeiro para você?', 'Confirmar que ela resolve o problema principal.', 'Apresentar o valor da entrega para quem vai recebê-la.', 'Garantir que as pessoas saibam como dar continuidade.', 'Revisar os detalhes e conferir os requisitos.']
];

const badge=code=>`<span class="disc-badge disc-${code.toLowerCase()}">${code} — ${styles[code][0]}</span>`;
const profile=project=>get('SELECT * FROM disc_profiles WHERE project=?',project);
const badges=row=>badge(row.first_style)+' '+badge(row.second_style);
export function discClientCard(req){
 const row=profile(req.project.id);
 const url=esc(req.root+path);
 let content;
 if(!row){
  content=`<p>Descubra seus dois estilos predominantes no trabalho.</p><a class="button disc-start" href="${url}">Fazer avaliação DISC</a>`;
 }else if(req.clientPreview||row.email===req.user.email){
  const resultUrl=req.clientPreview?esc(req.clientPreview.back+'/disc'):url;
  const label=req.clientPreview?'Ver resultado':'Ver meu resultado';
  content=`<p>${badges(row)}</p><p><strong>Atividades comerciais em destaque</strong><br>${guidanceFor(row)[0]}.</p><a href="${resultUrl}">${label}</a>`;
 }else{
  content='<p>O responsável desta empresa já concluiu a avaliação.</p>';
 }
 return `<div class="panel"><h2>Perfil DISC</h2>${content}</div>`;
}
export function discCompanyHeader(req){
 const row=profile(req.project.id);
 return row?`<p class="disc-company">Responsável · ${esc(row.name)}<br>Perfil DISC · ${badges(row)} <a href="${esc(req.root)}/disc">Ver resultado completo</a><br>Atividades comerciais em destaque · <strong>${guidanceFor(row)[0]}</strong></p>`:
  '<p class="disc-company">Perfil DISC · Aguardando avaliação do responsável</p>';
}

function page(res,body){
 res.locals.page('Avaliação DISC',`<section class="admin-content recognition-page"><div class="wrap"><img class="recognition-brand" src="/marca-01.png" alt="Anderson Magalhães | Método STAR Comercial"><h1>Avaliação DISC</h1>${body}</div></section>`);
}
function result(res,row,back){
 const [activities,contribution,development,exercise]=guidanceFor(row);
 page(res,`<p>Responsável · ${esc(row.name)}</p><h2>Seus dois estilos predominantes</h2><div class="grid two">
 ${[row.first_style,row.second_style].map(code=>`<section class="panel"><h3>${badge(code)}</h3><p>${styles[code][1]}</p></section>`).join('')}</div>
 <section class="panel disc-commercial">
  <h2>Como seu perfil pode contribuir na área comercial</h2>
  <h3>${activities}</h3><p>${contribution}</p>
  <h3>O que desenvolver</h3><p>${development}</p>
  <h3>Experimente na próxima reunião</h3><p>${exercise}</p>
 </section>
 <a class="admin-back" href="${esc(back)}">← Voltar</a>`);
}

export function discRoutes(client,admin){
 admin.get('/disc',(req,res)=>{
  const row=profile(req.project.id);
  if(!row)return res.sendStatus(404);
  result(res,row,req.root);
 });
 client.get(path,(req,res)=>{
  const row=profile(req.project.id);
  if(!req.clientPreview&&row?.email===req.user.email)return result(res,row,req.root+'/materiais');
  if(row&&!req.clientPreview)return page(res,'<p>O responsável desta empresa já concluiu a avaliação.</p>');
  const fields=questions.map(([prompt,...answers],index)=>`<fieldset class="disc-question"><legend>${index+1}. ${prompt}</legend>
   ${codes.map((_,offset)=>{
    const choice=(index+offset)%codes.length;
    return `<label class="recognition-consent"><input type="radio" name="q${index}" value="${codes[choice]}" required> ${answers[choice]}</label>`;
   }).join('')}</fieldset>`).join('');
  page(res,`<a class="admin-back" href="${esc(req.root)}/materiais">← Voltar a Materiais</a>
   <p>Se você é o responsável pela empresa no portal, escolha em cada situação a opção que mais se parece com sua forma de trabalhar. Seus dois estilos predominantes serão salvos na ficha da empresa e ficarão visíveis para a consultoria.</p>
   ${res.locals.form(req.root+path,input('name','Seu nome completo')+fields+button('Ver meus estilos'))}`);
 });
 client.post(path,(req,res)=>{
  const root=req.root+path;
  if(profile(req.project.id))return res.locals.go(root);
  const name=typeof req.body.name==='string'?req.body.name.trim():'';
  const choices=questions.map((_,index)=>req.body['q'+index]);
  if(!name||name.length>300||choices.some(code=>!codes.includes(code)))return res.locals.go(root,'Preencha seu nome e responda a todas as situações.');
  const ranking=codes.map(code=>({code,score:choices.filter(answer=>answer===code).length})).sort((a,b)=>b.score-a.score);
  const cutoff=ranking[1].score;
  const fixed=ranking.filter(item=>item.score>cutoff).map(item=>item.code);
  const tied=ranking.filter(item=>item.score===cutoff).map(item=>item.code);
  const slots=2-fixed.length;
  if(tied.length===slots){
   saveProfile(req,name,[...fixed,...tied]);
   return res.locals.go(root);
  }
  req.session.discTie={project:req.project.id,name,fixed,tied};
  res.locals.go(root+'/desempate');
 });
 client.get(path+'/desempate',(req,res)=>{
  const tie=req.session.discTie;
  if(tie?.project!==req.project.id||profile(req.project.id))return res.redirect(req.root+path);
  const options=tie.tied.map(code=>`<option value="${code}">${styles[code][0]}</option>`).join('');
  const fields=Array.from({length:2-tie.fixed.length},(_,index)=>`<label>${index?'Segundo estilo':'Estilo mais parecido com você'}<select name="style${index}" required><option value="">Selecione</option>${options}</select></label>`).join('');
  page(res,`<p>Alguns estilos ficaram empatados. Qual deles descreve melhor sua forma de trabalhar?</p>${res.locals.form(req.root+path+'/desempate',fields+button('Ver meus estilos'))}`);
 });
 client.post(path+'/desempate',(req,res)=>{
  const root=req.root+path;
  const tie=req.session.discTie;
  if(tie?.project!==req.project.id||profile(req.project.id))return res.locals.go(root);
  const selected=Array.from({length:2-tie.fixed.length},(_,index)=>req.body['style'+index]);
  if(new Set(selected).size!==selected.length||selected.some(code=>!tie.tied.includes(code)))return res.locals.go(root+'/desempate','Escolha os estilos solicitados, sem repetir.');
  saveProfile(req,tie.name,[...tie.fixed,...selected]);
  delete req.session.discTie;
  res.locals.go(root);
 });
}

function saveProfile(req,name,[first,second]){
 run('INSERT INTO disc_profiles(project,email,name,first_style,second_style) VALUES(?,?,?,?,?) ON CONFLICT(project) DO NOTHING',req.project.id,req.user.email,name,first,second);
}
