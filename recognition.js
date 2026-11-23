import {button,esc} from './view.js';

const profiles=[
 ['Feedback específico','Peça que a pessoa diga qual atitude observou e por que ela ajudou.'],
 ['Atenção individual','Combine uma conversa breve, com tempo para ouvir e trocar impressões.'],
 ['Apoio na prática','Diga qual tarefa ou obstáculo faria mais diferença se alguém ajudasse a resolver.'],
 ['Reconhecimento em equipe','Combine em que contexto e com quem você gostaria que sua contribuição fosse mencionada.'],
 ['Gesto personalizado','Conte que tipo de agradecimento combina com seus interesses e com o contexto da equipe.']
];

const situations=[
 ['Você ajudou a equipe a recuperar uma proposta que estava parada.',[
  'Ouvir da liderança o que você fez bem e por que isso ajudou.',
  'Ter uma conversa reservada para compartilhar o que aprendeu.',
  'Receber ajuda para concluir uma tarefa que ficou acumulada.',
  'Ser reconhecido na reunião da equipe, se você se sentir à vontade.',
  'Receber um pequeno gesto de agradecimento ligado a algo de que gosta.'
 ]],
 ['Você organizou o histórico de contatos para facilitar a passagem de carteira.',[
  'Ouvir quais informações deixaram a passagem mais clara.',
  'Reservar alguns minutos para contar como montou o histórico.',
  'Ter ajuda para concluir a atualização dos contatos restantes.',
  'Ter sua contribuição citada no alinhamento da carteira.',
  'Receber um agradecimento escolhido pensando na sua rotina.'
 ]],
 ['Você acompanhou um colega novo durante sua primeira reunião comercial.',[
  'Ouvir que uma orientação sua ajudou o colega a ganhar segurança.',
  'Conversar em particular com o colega sobre como foi a reunião.',
  'Receber ajuda para reagendar uma atividade que precisou adiar.',
  'Ter seu apoio reconhecido na conversa de integração.',
  'Receber um pequeno presente escolhido pelo colega.'
 ]],
 ['Uma negociação difícil avançou depois que você esclareceu o prazo de entrega.',[
  'Receber um comentário sobre a clareza com que explicou o prazo.',
  'Rever a negociação em uma conversa individual com sua liderança.',
  'Ter ajuda para preparar o registro dos próximos passos.',
  'Ser reconhecido na reunião de acompanhamento comercial.',
  'Receber um mimo que você possa aproveitar durante a semana.'
 ]],
 ['Você percebeu uma dúvida recorrente e preparou uma resposta para o time usar.',[
  'Ouvir de um colega em que conversa a resposta fez diferença.',
  'Ter tempo reservado para discutir como aprimorar a resposta.',
  'Receber ajuda para incluir o texto nos materiais da equipe.',
  'Ter sua contribuição mencionada na apresentação do novo material.',
  'Receber um gesto escolhido de acordo com um interesse seu.'
 ]],
 ['Você assumiu o contato com um cliente enquanto outra pessoa estava ausente.',[
  'Ouvir o que você fez para manter o cliente informado.',
  'Conversar com a pessoa que voltou para trocar o contexto com calma.',
  'Receber ajuda com uma entrega da sua própria carteira.',
  'Ter sua contribuição citada no fechamento da semana.',
  'Receber um agradecimento personalizado de quem você substituiu.'
 ]],
 ['Você propôs um ajuste que reduziu o retrabalho na preparação de propostas.',[
  'Ouvir qual etapa ficou mais simples graças ao ajuste.',
  'Ter uma conversa individual para discutir como chegou à ideia.',
  'Receber ajuda para colocar o ajuste em prática nas demais carteiras.',
  'Ver sua contribuição reconhecida quando o novo fluxo for apresentado.',
  'Receber um item útil para o seu dia a dia como agradecimento.'
 ]],
 ['Você ajudou a equipe a manter os compromissos durante uma semana corrida.',[
  'Ouvir um exemplo concreto de compromisso que seu apoio preservou.',
  'Ter tempo para conversar sobre como foi a semana para você.',
  'Receber apoio para reorganizar as prioridades da semana seguinte.',
  'Ser reconhecido no início da próxima reunião de equipe.',
  'Receber um pequeno gesto de agradecimento no fim da semana.'
 ]],
 ['Você trouxe um aprendizado importante de uma proposta que não avançou.',[
  'Ouvir por que seu relato ajudou a equipe a entender o que aconteceu.',
  'Ter uma conversa reservada para explorar o aprendizado.',
  'Receber ajuda para transformar a conclusão em um ajuste no processo.',
  'Ter sua contribuição citada ao compartilhar a lição com a equipe.',
  'Receber uma lembrança escolhida pensando no que você gosta.'
 ]],
 ['Você preparou os dados para uma reunião de revisão comercial.',[
  'Ouvir qual decisão ficou mais fácil com os dados que preparou.',
  'Conversar a sós com quem conduziu a revisão para ouvir a devolutiva.',
  'Ter ajuda para atualizar os dados depois da reunião.',
  'Receber crédito pela preparação na abertura da reunião.',
  'Receber um pequeno agradecimento ligado à sua rotina de trabalho.'
 ]],
 ['Você percebeu que dois colegas haviam combinado ações diferentes e ajudou a alinhá-las.',[
  'Ouvir como sua intervenção evitou confusão para o cliente.',
  'Ter uma conversa com um dos colegas para revisar o que funcionou.',
  'Dividir com a equipe a tarefa de registrar os novos combinados.',
  'Ter sua contribuição citada no próximo alinhamento do time.',
  'Receber um gesto pessoal de agradecimento dos colegas.'
 ]],
 ['Você testou uma abordagem nova e trouxe exemplos para que a equipe pudesse avaliar.',[
  'Ouvir quais exemplos tornaram a avaliação mais útil.',
  'Ter uma conversa com a liderança sobre o que você percebeu no teste.',
  'Receber ajuda para organizar os exemplos de uma próxima rodada.',
  'Ser reconhecido na reunião em que o teste for comentado.',
  'Receber um pequeno gesto que reflita um interesse seu.'
 ]],
 ['Você cumpriu uma entrega importante sem precisar que alguém lembrasse do prazo.',[
  'Ouvir por que sua forma de acompanhar o prazo ajudou o projeto.',
  'Ter um momento individual para compartilhar como organizou a entrega.',
  'Receber ajuda para preparar o próximo compromisso.',
  'Ter a entrega mencionada no fechamento do ciclo da equipe.',
  'Receber um agradecimento personalizado pela entrega.'
 ]],
 ['Você mostrou a um colega como registrar melhor o próximo passo de uma proposta.',[
  'Ouvir qual parte da sua explicação resolveu a dúvida.',
  'Conversar com o colega para entender como ele aplicou a orientação.',
  'Receber ajuda para reunir exemplos de registros bem feitos.',
  'Ter seu apoio reconhecido na próxima conversa da equipe.',
  'Receber uma lembrança escolhida por quem recebeu a orientação.'
 ]],
 ['No fim de um ciclo, a equipe percebeu que sua contribuição ajudou a tornar a rotina mais previsível.',[
  'Ouvir exemplos de mudanças que aconteceram graças à sua contribuição.',
  'Ter uma conversa reservada de fechamento com sua liderança.',
  'Receber apoio para assumir a próxima prioridade com tranquilidade.',
  'Ter sua contribuição reconhecida no fechamento do ciclo com a equipe.',
  'Receber um gesto de agradecimento pensado especialmente para você.'
 ]]
];

const title='Reconhecimento no trabalho';
const rootPath='/materiais/reconhecimento';
const testPath='/materiais/testar-reconhecimento';
const isTest=req=>req.path.startsWith(testPath);
const back=req=>isTest(req)?req.root+'/area-cliente'+rootPath:req.root+'/materiais';
const page=(res,body)=>res.locals.page(title,`<section class="admin-content recognition-page"><div class="wrap">${body}</div></section>`);
const answers=req=>isTest(req)?req.session.recognitionTests?.[req.project.id]||[]:req.session.recognitionAnswers||[];
const testNotice=req=>isTest(req)?'<p class="admin-meta">Modo de teste · Respostas separadas da avaliação do cliente</p>':'';
const stepPath=(root,step)=>root+'?situacao='+step;

function question(req,res,root,step){
 const [scenario,choices]=situations[step-1];
 const saved=answers(req)[step-1];
 const options=choices.map((_,index)=>(index+step-1)%choices.length);
 const rows=options.map(index=>`<tr><th scope="row">${esc(choices[index])}</th>${['most','least'].map(name=>
  `<td><label><input type="radio" name="${name}" value="${index}" aria-label="${name==='most'?'Mais':'Menos'} relevante: ${esc(choices[index])}" required${saved?.[name]===index?' checked':''}></label></td>`).join('')}</tr>`).join('');
 const fields=`<table class="recognition-options"><thead><tr><th scope="col">Gesto</th><th scope="col">Mais</th><th scope="col">Menos</th></tr></thead><tbody>${rows}</tbody></table>`;
 const controls=`<div class="client-actions">${step>1?`<a class="admin-back" href="${esc(stepPath(root,step-1))}">← Anterior</a>`:''}
  ${button(step===situations.length?'Ver resultado':'Próxima situação')}</div>`;
 page(res,`<a class="admin-back" href="${esc(back(req))}">← ${isTest(req)?'Voltar à avaliação':'Voltar a Materiais'}</a>
  ${testNotice(req)}<h1>${title}</h1><p class="admin-meta" id="recognition-progress">Situação ${step} de ${situations.length}</p><progress aria-labelledby="recognition-progress" value="${step}" max="${situations.length}"></progress><h2>${esc(scenario)}</h2>
  <p>Marque um gesto que faria mais diferença e outro que faria menos.</p>${res.locals.form(root,`<input type="hidden" name="step" value="${step}">${fields}${controls}`)}`);
}

function report(req,res,root){
 const scores=profiles.map(([name,tip],index)=>{
  const most=answers(req).filter(answer=>answer.most===index).length;
  const least=answers(req).filter(answer=>answer.least===index).length;
  return {name,tip,most,least,score:most-least};
 }).sort((a,b)=>b.score-a.score);
 const leaders=scores.filter(item=>item.score===scores[0].score);
 const recommendation=leaders.map(item=>`<p><strong>${item.name}.</strong> ${item.tip}</p>`).join('');
 page(res,`<article class="recognition-report">
  ${testNotice(req)}<p class="admin-meta">Consultoria Anderson Magalhães · STAR 90</p><h1>Seu resultado</h1>
  <p>${esc(req.project.name)} · ${title}</p>
  <div class="panel"><h2>${leaders.length===1?'Preferência em destaque':'Preferências empatadas em destaque'}</h2>${recommendation}</div>
  <div class="panel admin-table"><table><thead><tr><th scope="col">Gesto</th><th scope="col">Mais</th><th scope="col">Menos</th><th scope="col">Saldo</th></tr></thead>
  <tbody>${scores.map(item=>`<tr><td>${item.name}</td><td>${item.most}</td><td>${item.least}</td><td>${item.score}</td></tr>`).join('')}</tbody></table></div>
  <p>O saldo é a diferença entre as escolhas de mais e menos relevância. Use o resultado para conversar sobre suas preferências no trabalho.</p></article>
  <div class="client-actions recognition-report-actions"><button class="button" type="button" data-print-report>Salvar relatório em PDF</button>
  ${res.locals.form(root+'/reiniciar','<button class="admin-secondary">Refazer avaliação</button>','')}
  <a class="admin-back" href="${esc(back(req))}">← ${isTest(req)?'Voltar à avaliação':'Voltar a Materiais'}</a></div>`);
}

export function recognitionRoutes(router,admin=false){
 const route=admin?testPath:rootPath;
 router.get(route,(req,res)=>{
  const root=req.root+route;
  const saved=answers(req);
  const next=Math.min(saved.length+1,situations.length);
  if(!req.clientPreview&&req.query.resultado==='1'&&saved.length===situations.length)return report(req,res,root);
  const step=Number(req.query.situacao);
  if(!req.clientPreview&&Number.isInteger(step)&&step>=1&&step<=next)return question(req,res,root,step);
  const action=req.clientPreview?`<a class="button" href="${esc(req.clientPreview.back+testPath+'?situacao=1')}">Testar avaliação</a>`:`<a class="button" href="${esc(saved.length===situations.length?root+'?resultado=1':stepPath(root,next))}">${saved.length===situations.length?'Ver resultado':saved.length?'Continuar avaliação':'Começar avaliação'}</a>`;
  page(res,`<a class="admin-back" href="${esc(back(req))}">← ${isTest(req)?'Voltar à avaliação':'Voltar a Materiais'}</a>${testNotice(req)}<h1>Como você prefere ser reconhecido no trabalho?</h1>
   <div class="panel recognition-intro"><p>Em 15 situações, escolha o gesto que faria mais diferença para você e o que faria menos.</p>
   <p>Ao final, veja suas preferências e salve um relatório para conversar com sua liderança.</p><div class="recognition-features"><span>Uma situação por tela</span><span>Resultado imediato</span><span>Relatório em PDF</span></div>${action}</div>`);
 });
 router.post(route,(req,res)=>{
  const root=req.root+route;
  const saved=answers(req);
  const step=Number(req.body.step);
  if(!Number.isInteger(step)||step<1||step>Math.min(saved.length+1,situations.length))return res.sendStatus(400);
  const {most,least}=req.body;
  const valid=value=>typeof value==='string'&&/^[0-4]$/.test(value);
  if(!valid(most)||!valid(least)||most===least)return res.locals.go(stepPath(root,step),'Escolha dois gestos diferentes para avançar.');
  saved[step-1]={most:Number(most),least:Number(least)};
  if(admin){
   req.session.recognitionTests??={};
   req.session.recognitionTests[req.project.id]=saved;
  }else req.session.recognitionAnswers=saved;
  res.locals.go(step===situations.length?root+'?resultado=1':stepPath(root,step+1));
 });
 router.post(route+'/reiniciar',(req,res)=>{
  if(admin)delete req.session.recognitionTests?.[req.project.id];
  else delete req.session.recognitionAnswers;
  res.locals.go(stepPath(req.root+route,1));
 });
}
