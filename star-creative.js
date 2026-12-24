import {speech} from "./star-speech.js";
import sharp from 'sharp';
import {plan} from './star-plan.js';
import {esc} from './view.js';

const copy=[
['Reconheça uma atitude concreta de alguém da equipe.','Agradeça a alguém da equipe. Diga que atitude fez diferença para o cliente.','Agradeça hoje'],
['Hoje é dia de agradecer.','Feliz Natal, com carinho, Anderson.','Boas festas!'],
['Preço de R$ 100 e custo variável de R$ 70. Sobram R$ 30 por unidade.','Com 10% de desconto, sobram R$ 20. Para gerar R$ 300 de contribuição, passe de 10 para 15 vendas.','Simule antes de negociar'],
['Sua equipe sabe até onde pode negociar?','Sim, por produto   /   Depende de mim','Vote na enquete'],
['Exemplo A • 40 contatos, 2 vendas. Conversão de 5%.','Exemplo B • 15 contatos, 3 vendas. Conversão de 20%.','Compare a margem também'],
['Pense na última venda fechada.','Indicação, Instagram ou outro canal?','Responda sem citar nomes'],
['Relembre três conversas com clientes.','Qual decisão você tomou porque ouviu um cliente?','Leve a resposta para 2027'],
['Uma nova rotina pode começar com um hábito.','Qual hábito você quer levar para 2027?','Conte na caixa abaixo'],
['STAR 90 • Localize a etapa em que a venda trava.','Escolha uma mudança. Exemplo: reduzir o tempo até o primeiro atendimento.','Quantos contatos viram conversas?'],
['Onde começar janeiro?','Atender mais rápido ou qualificar melhor?','Escolha na enquete'],
['Anote a chegada e a primeira resposta humana para dez contatos em horário comercial.','Compare manhã e tarde. Conte também quantos ficaram sem resposta.','Teste uma escala no pico'],
['Uma saudação automática resolveu a dúvida?','Meça à parte o tempo até a primeira resposta humana.','Observe o tempo de espera'],
['1. O que precisa mudar na sua operação?','2. Quanto custa manter tudo como está?','3. Como vão escolher a solução?'],
['Ouça antes de apresentar a solução.','Como você descobre a prioridade do cliente?','Escreva sua pergunta'],
['Escolha um período com ciclo completo. Conte contatos, reuniões e pedidos do mesmo grupo.','Liste dois motivos de perda que se repetiram.','Que decisão precisa tomar?'],
['Pense no último ciclo completo.','Contatos  •  Reuniões  •  Pedidos','Já tenho  /  Vou levantar'],
['Em qual passagem os clientes deixam de avançar?','Exemplo: 40 contatos, 20 reuniões e 4 vendas. Que objeções surgiram nas reuniões?','Envie STAR no Direct'],
['Onde estão suas dúvidas?','Qual etapa da venda você quer entender melhor?','Envie STAR no Direct'],
['Antes de dar desconto, pergunte o que pesou na comparação.','O valor total, o prazo ou o que está incluído?','Escute antes de negociar'],
['Pense nas últimas negociações.','O que mais trava suas vendas?','Preço  /  Prazo'],
['Exemplo de recompra a cada 60 dias. Separe compras feitas há 50, 60 e 90 dias.','Pergunte se o consumo mudou e registre a janela de reposição indicada pelo cliente.','Respeite o canal autorizado'],
['Observe o histórico de pedidos.','Quanto você conhece a frequência de compra da sua carteira?','Avalie de 0 a 10'],
['Semana 1 • Divida as reuniões realizadas pelas marcadas.','Semana 2 • Teste uma confirmação na véspera e calcule a taxa novamente.','Compare e repita o teste'],
['Considere todas as reuniões marcadas.','Você acompanha as reuniões que não aconteceram?','Toda semana  /  Ainda não'],
['2 minutos • Escolha uma dificuldade, como a comparação com um concorrente.','5 minutos • Simule a conversa com um colega.','3 minutos • Avalie e repita'],
['Pense em uma conversa difícil.','Qual frase do cliente deixa sua equipe sem resposta?','Conte sem citar nomes'],
['Some a receita dos três maiores clientes e divida pelo faturamento do período.','Exemplo: R$ 45 mil em R$ 100 mil representam 45%. Simule uma queda nas compras desse grupo.','Reveja sua prospecção'],
['Pense nos três maiores clientes.','Quanto eles representam no faturamento?','Sei  /  Vou calcular'],
['Traga uma dificuldade que se repete. Por que as reuniões caíram?','Vamos localizar a etapa, escolher uma ação e definir o indicador do diagnóstico.','Envie STAR no Direct'],
['O que você quer ver no próximo ciclo?','Qual tema comercial você gostaria de aprofundar?','Envie STAR no Direct']
];
let logo;
export const canPlan=([w,c])=>process.env.PILOT_ONLY==='1'&&w==='am-consultoria'&&c==='star90';
export async function creative(day){
 if(!/^(?:[1-9]|[12]\d|30)$/.test(String(day))||Array.isArray(day))throw Error('Dia inválido');
 const p=plan[day-1],[interest,desire,action]=copy[day-1];
 logo??=(await sharp(new URL('./public/marca-01.png',import.meta.url).pathname).resize(210).png({palette:true,colours:128}).toBuffer()).toString('base64');
 return {template:"portrait30",brand:'STAR 90',attention:p.title,interest,desire,action,base:'#08192e',accent:'#edbd70',link:'',logo,campaign:p.pillar==='Conversão'?'Promocional':'Educativa'};
}
export function planIntro(scope,link,day){
 if(!canPlan(scope))return '';
 const href=params=>esc(link(scope,params));
 const p=plan[day-1];
 const list=plan.map((item,i)=>`<p><a href="${href({day:i+1})}">${item.date.slice(5).split('-').reverse().join('/')} · ${item.format} · ${esc(item.title)}</a></p>`).join('');
 return `<details ${p?'':'open'}><summary>Plano de 30 dias · Abrir uma composição</summary>${list}</details>`+(p?`<article><small>Dia ${day} · ${p.format} · Rascunho</small><h2>${esc(p.title)}</h2>
 <div class="studio-strip">${(p.format==='Imagem'?['post0']:Array.from({length:4},(_,n)=>(p.format==='Carrossel'?'slide':'story')+n)).map(asset=>`<img alt="Prévia ${asset}" src="${href({day,asset})}">`).join('')}</div>
 <p>${esc(p.caption||p.script)}</p>${speech[day]?`<h3>Fala sugerida · 20 segundos</h3><ol>${speech[day].map((s,i)=>`<li>${i*5}–${i*5+5}s · ${esc(s)}</li>`).join("")}</ol>`:""}<p>Prévia com retrato. Adicione enquetes e caixas de resposta no Instagram. Edite a composição abaixo e confira a legenda gerada antes de aprovar.</p></article>`:'');
}
