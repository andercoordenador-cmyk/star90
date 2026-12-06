const menu = document.querySelector('.am-mobile-menu');
if (menu) {
  menu.querySelectorAll('a').forEach(link => link.addEventListener('click', () => { menu.open = false; }));
  menu.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !menu.open) return;
    menu.open = false;
    menu.querySelector('summary').focus();
  });
}

const hero = document.querySelector('.am-hero');
if (hero) {
  const button = hero.querySelector('.am-motion');
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  function syncMotion() {
    button.hidden = !motion.matches;
    button.textContent = hero.hasAttribute('data-motion-paused') ? 'Retomar movimento' : 'Pausar movimento';
  }
  button.addEventListener('click', () => {
    hero.toggleAttribute('data-motion-paused');
    syncMotion();
  });
  motion.addEventListener('change', syncMotion);
  syncMotion();
}

const funnel = document.querySelector('.am-funnel');
if (funnel) {
  const announcement = funnel.querySelector('[data-funnel-announcement]');
  funnel.addEventListener('change', event => {
    const radio = event.target;
    if (radio.name !== 'am-challenge' || !radio.checked) return;
    const panel = document.getElementById(radio.getAttribute('aria-controls'));
    announcement.textContent = panel.querySelector('h3').textContent + '. ' +
      panel.querySelector('h3 + p').textContent;
  });
}

if ('IntersectionObserver' in window) {
  const visibleSections = new Set();
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) visibleSections.add(entry.target);
      else visibleSections.delete(entry.target);
    }
    document.body.classList.toggle('am-chat-suppressed', visibleSections.size > 0);
  });
  document.querySelectorAll('[data-suppress-chat]').forEach(section => observer.observe(section));
}

const diagnostic = document.querySelector('#diagnostico .am-form');
if (diagnostic) {
  const button = diagnostic.querySelector('button[type="submit"]');
  const fields = [...diagnostic.querySelectorAll('[aria-describedby^="am-error-"]')];
  const failure = diagnostic.querySelector('[data-diagnostic-error]');
  const progress = diagnostic.querySelector('[data-diagnostic-progress]');
  const confirmation = document.querySelector('[data-diagnostic-success]');
  const label = button.textContent;
  const errorFor = field => document.getElementById(field.getAttribute('aria-describedby'));

  function showError(field, message) {
    const error = errorFor(field);
    error.textContent = message;
    error.hidden = !message;
    if (message) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
  }

  for (const field of fields) {
    field.addEventListener('invalid', () => showError(field, field.validationMessage));
    field.addEventListener('input', () => {
      if (field.hasAttribute('aria-invalid')) showError(field, field.validationMessage);
    });
  }

  diagnostic.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    failure.hidden = true;
    for (const field of fields) showError(field, '');
    button.disabled = true;
    button.textContent = 'Enviando…';
    progress.textContent = 'Enviando…';

    try {
      const response = await fetch(diagnostic.action, {
        method: 'POST',
        headers: {Accept: 'application/json'},
        body: new URLSearchParams(new FormData(diagnostic)),
        signal: AbortSignal.timeout(15000)
      });
      if (response.status === 403) {
        const page = await fetch('/', {cache: 'no-store', signal: AbortSignal.timeout(8000)});
        const html = new DOMParser().parseFromString(await page.text(), 'text/html');
        const token = html.querySelector('.am-form input[name="_csrf"]')?.value;
        if (token) diagnostic.elements._csrf.value = token;
        throw new Error(token ? 'Sessão renovada. Seus dados foram mantidos. Tente enviar novamente.' :
          'A sessão expirou. Seus dados continuam no formulário. Tente novamente em instantes.');
      }
      if (response.status === 429) throw new Error('Muitas tentativas. Seus dados foram mantidos. Aguarde alguns minutos e tente novamente.');
      const result = await response.json();
      if (response.status === 422) {
        for (const field of fields) showError(field, result.errors?.[field.name] || '');
        fields.find(field => field.hasAttribute('aria-invalid'))?.focus();
        if (!result.message) return;
      }
      if (!response.ok || result.received !== true || typeof result.message !== 'string') {
        throw new Error(result.message || '');
      }
      confirmation.textContent = result.message;
      confirmation.hidden = false;
      diagnostic.hidden = true;
      confirmation.focus();
    } catch (error) {
      failure.textContent = error.name === 'Error' && error.message ? error.message :
        'Não foi possível confirmar o recebimento. Seus dados foram mantidos. Tente novamente.';
      failure.hidden = false;
    } finally {
      button.disabled = false;
      button.textContent = label;
      progress.textContent = '';
    }
  });
}
