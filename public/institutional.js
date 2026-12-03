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
