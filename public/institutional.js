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
