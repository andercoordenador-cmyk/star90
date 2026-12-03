(() => {
  const template = document.getElementById('star-intro-template');
  if (!template) return;
  const intro = template.content.querySelector('dialog');
  template.remove();
  if (!intro?.showModal) return;

  const key = 'star90:opening:v1';
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch {
    // Keep access to the page immediate if the browser blocks session storage.
    return;
  }

  const navigation = performance.getEntriesByType('navigation')[0];
  const previousPage = document.referrer && new URL(document.referrer);
  if (motion.matches || document.hidden || location.hash ||
      navigation?.type === 'back_forward' ||
      (previousPage && previousPage.origin === location.origin &&
       previousPage.pathname !== location.pathname)) return;

  const listeners = new AbortController();
  const { signal } = listeners;
  let deadline;
  function finish(moveFocus = false) {
    clearTimeout(deadline);
    listeners.abort();
    intro.close();
    intro.remove();
    document.body.classList.remove('star-intro-playing');
    if (moveFocus) document.getElementById('inicio')?.focus({ preventScroll: true });
  }

  intro.querySelector('button').addEventListener('click', () => finish(true), { signal });
  intro.addEventListener('cancel', event => {
    event.preventDefault();
    finish(true);
  }, { signal });
  intro.addEventListener('animationend', event => {
    if (event.target === intro && event.animationName === 'star-intro-exit') finish();
  }, { signal });
  motion.addEventListener('change', event => { if (event.matches) finish(); }, { signal });
  addEventListener('pagehide', () => finish(), { signal });

  document.body.prepend(intro);
  intro.showModal();
  document.body.classList.add('star-intro-playing');
  deadline = setTimeout(finish, 3500);
})();
