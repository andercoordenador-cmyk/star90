const challenges = [
  {
    id: 'prospeccao',
    label: 'Faltam novos clientes',
    title: 'Estruture a prospecção',
    description: 'Defina quais empresas priorizar e reserve um horário fixo na semana para iniciar novas conversas.',
    message: 'Olá, AM! Quero conversar sobre como estruturar a prospecção para conquistar novos clientes.',
    path: 'M0 40 C104 40 102 120 210 120 S316 40 420 40'
  },
  {
    id: 'processo',
    label: 'Cada vendedor vende de um jeito',
    title: 'Organize o processo de vendas',
    description: 'Revise as propostas em aberto. Registre o responsável, o próximo passo e a data de retorno de cada uma.',
    message: 'Olá, AM! Quero conversar sobre como organizar o processo de vendas da minha equipe.',
    path: 'M0 120 H420'
  },
  {
    id: 'meta',
    label: 'A equipe não bate a meta',
    title: 'Descubra onde a meta está escapando',
    description: 'Compare oportunidades, propostas e vendas fechadas. Identifique em qual etapa a equipe perde mais negócios e defina uma ação para a semana.',
    message: 'Olá, AM! Quero conversar sobre como descobrir onde a meta de vendas da minha equipe está escapando.',
    path: 'M0 200 C104 200 102 120 210 120 S316 200 420 200'
  }
];

const check = '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m3.5 8 3 3 6-6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export function salesFunnel(contactUrl) {
  return `<section class="am-section am-surface am-funnel" id="consultoria" data-suppress-chat aria-labelledby="am-funnel-title">
   <div class="am-wrap">
    <h2 id="am-funnel-title">Onde suas vendas estão travando?</h2>
    <p class="am-section-intro" id="am-funnel-instruction">Escolha um desafio para ver por onde começar.</p>
    <fieldset class="am-funnel-fieldset" aria-describedby="am-funnel-instruction">
     <legend class="am-funnel-quiet">Desafios comerciais</legend>
     <div class="am-funnel-layout">
      ${challenges.map(({id,label,title,description,message},index)=>`
       <input class="am-funnel-radio am-funnel-quiet" type="radio" name="am-challenge" value="${id}" id="am-funnel-${id}" aria-controls="am-funnel-panel-${id}"${index===1?' checked':''}>
       <label class="am-funnel-option" for="am-funnel-${id}"><span>${label}</span><span class="am-funnel-check" aria-hidden="true">${check}</span></label>
       <article class="am-funnel-panel" id="am-funnel-panel-${id}" aria-labelledby="am-funnel-heading-${id}">
        <p class="am-funnel-panel-label">Por onde começar</p>
        <h3 id="am-funnel-heading-${id}">${title}</h3>
        <p>${description}</p>
        <a class="button" href="${contactUrl}?text=${encodeURIComponent(message)}">Conversar com a AM</a>
       </article>`).join('')}
      <div class="am-funnel-map">
       <svg viewBox="0 0 420 240" preserveAspectRatio="none" aria-hidden="true">
        ${challenges.map(({id,path})=>`<path data-funnel-path="${id}" d="${path}" vector-effect="non-scaling-stroke"/>`).join('')}
       </svg>
       <span>Diagnóstico comercial</span>
      </div>
     </div>
    </fieldset>
    <p class="am-funnel-quiet" data-funnel-announcement role="status"></p>
   </div>
  </section>`;
}
