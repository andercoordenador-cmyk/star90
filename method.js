// Apostila STAR 90 (2026), p. 4; módulos nas pp. 5–11 e fichas nas pp. 12–14.
export const starPillars = [
 ['S','Situação','Onde a proposta trava e como sabemos disso?','Evidência e linha de base.'],
 ['T','Tarefa','Qual dificuldade vamos atacar primeiro?','Prioridade, indicador, responsável e prazo.'],
 ['A','Ação','O que a equipe vai fazer de forma diferente?','Rotina de revisão e ações com data.'],
 ['R','Resultado','O que mudou e quem assume a continuidade?','Comparativo e transferência ao gestor.']
];
export const cycleModules = [[0,3],[3,5],[5,7]];
export const moduleStages = ['S','T','A','A','A','R','R'];
export const officialMilestones = [30,60,90];
export const modules = [
 'Enxergue o funil como ele funciona','Escolha a primeira prioridade','Coloque o acompanhamento em prática',
 'Destrave as propostas prioritárias','Ajuste a rotina usando indicadores','Compare o Dia 1 com o Dia 90','Transfira a gestão para a equipe'
];
export const cycles = [
 ['Organizar a implantação','Mapa do funil, meta e primeira revisão.','Carla confirma com o comprador quem aprova o orçamento e quando será a decisão.'],
 ['Ajustar a rotina','Propostas priorizadas, painel revisto e ajuste com data.','Marcos confirma a data da validação técnica antes da próxima revisão.'],
 ['Transferir a gestão','Comparativo Dia 1 × Dia 90 e plano de continuidade.','O gestor conduz a próxima reunião e revisa o indicador acordado.']
];
export const moduleGuidance=[
 'Situação. Faça um recorte do projeto, confira as etapas e critérios e separe o impedimento confirmado da informação a confirmar.',
 'Tarefa. Selecione um gargalo tratável. Registre indicador, linha de base, meta acordada, responsável e data de revisão.',
 'Ação. Escreva o próximo passo com verbo, finalidade, responsável e prazo. Revise primeiro ações vencidas e decisões da liderança.',
 'Ação. Priorize por possibilidade de agir, prazo e decisão da liderança. Separe motivo confirmado e hipótese.',
 'Ação. Meça proporção de propostas abertas sem próximo passo completo, mediana de dias em aberto e conversão entre propostas decididas. Registre fonte, período, volume e lacunas.',
 'Resultado. Compare Dia 1 e Dia 90 no mesmo recorte e definição. Apresente volumes e limites. Registre o desfecho da proposta inicial.',
 'Resultado. O gestor conduz a revisão e registra a próxima reunião, o indicador, os responsáveis e os prazos.'
];
export const diagnosticStatuses={draft:'Rascunho',submitted:'Em revisão',more:'Complementos solicitados',validated:'Validado'};
export const diagnostic = [
 ['Recorte do projeto','Equipe, carteira ou unidade','Gestor responsável','Ponto focal dos dados'],
 ['Funil atual','Etapas reais','Critérios de avanço','CRM ou planilha','Gargalo percebido'],
 ['Proposta em andamento','Código interno','Etapa','Data de envio','Última interação','Impedimento confirmado','Informação a confirmar','Próxima ação','Responsável','Prazo'],
 ['Linha de base','Indicador','Valor inicial','Fonte','Período ou data de corte','Volume analisado','Evidência','Lacunas de dados']
];
export const sheets = [
 ['Retrato do Dia 1','Equipe ou carteira do projeto','Gestor e ponto focal de dados','Gargalo e evidência','Indicador, linha de base, fonte e data','Funil e critérios de avanço'],
 ['Raio-X de uma proposta parada',...diagnostic[2].slice(1),'Desfecho no Dia 90'],
 ['Plano de ação STAR','Situação e evidência','Tarefa, indicador e meta','Ação, responsável e prazo','Resultado observado e decisão','Data de revisão'],
 ['Pauta da revisão semanal','Data da reunião','Gestor','Indicador em análise'],
 ['Página de decisão da diretoria','Marco e data','O que observamos e qual foi a evidência','O que foi decidido','Quem assume e até quando','O que ficou pendente para a próxima revisão'],
 ['Painel comparativo Dia 1 × Dia 90','Decisão','Mudanças que afetam a comparabilidade'],
 ['Plano de continuidade','Gestor responsável pela rotina','Data da próxima revisão','Pauta da próxima revisão','Indicador a acompanhar','Pendência e decisão necessária','Próxima ação, responsável e prazo','Data da revisão conduzida pelo gestor','Local da rotina documentada']
];
export const checks = [
 ['Equipe e gestor definidos. Funil e critérios de avanço registrados.','Prioridade, indicador, linha de base e meta combinados.','Primeira revisão registrada com próximas ações, responsáveis e prazos.'],
 ['Propostas paradas priorizadas e equipe orientada.','Painel revisto com fonte, período, volume e lacunas.','Ajuste da rotina e data da próxima leitura definidos.'],
 ['Comparativo feito e proposta da abertura revisitada.','Gestor conduziu uma revisão e recebeu a rotina documentada.','Relatório apresentado e próxima reunião agendada.']
];
export const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function timeGreeting(now=new Date()){
 const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',hourCycle:'h23'}).format(now));
 return hour<12?'Bom dia':hour<18?'Boa tarde':'Boa noite';
}
export const dateOK = value => /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
export const dayDiff = (from,to) => (Date.parse(to)-Date.parse(from))/86400000;
export const milestone = (start,day) => new Date(Date.parse(start)+(day-1)*86400000).toISOString().slice(0,10);
export const localDate = date => date ? date.split('-').reverse().join('/') : 'A definir';
export function metrics({missing,total,ages,won,lost}){
 const sorted=[...ages].sort((a,b)=>a-b);
 const middle=Math.floor(sorted.length/2);
 return [
  {value:total ? 100*missing/total : null,count:missing,total,unit:'%'},
  {value:sorted.length ? (sorted[middle]+sorted[Math.floor((sorted.length-1)/2)])/2 : null,total:sorted.length,unit:' dias'},
  {value:won+lost ? 100*won/(won+lost) : null,count:won,total:won+lost,unit:'%'}
 ];
}
