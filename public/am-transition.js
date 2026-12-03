(() => {
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  let cover;
  let active;
  function revealBrand() {
    if (!motion.matches || !document.body) return;
    if (!cover) {
      cover = document.createElement('div');
      cover.className = 'am-route-transition';
      cover.setAttribute('aria-hidden', 'true');
      document.body.append(cover);
    }
    active?.cancel();
    cover.hidden = false;
    const animation = cover.animate([
      { opacity: 0, offset: 0 },
      { opacity: 1, offset: .18 },
      { opacity: 1, offset: .68 },
      { opacity: 0, offset: 1 }
    ], { duration: 520, fill: 'both' });
    active = animation;
    animation.onfinish = () => {
      if (active !== animation) return;
      cover.hidden = true;
      animation.cancel();
      active = null;
    };
  }

  addEventListener('hashchange', revealBrand);

  // Some history entries arrive without a native transition, even in supported browsers.
  function revealOnArrival(restored = false) {
    const navigation = performance.getEntriesByType('navigation')[0];
    if (restored || navigation?.type === 'back_forward' || window.navigation?.activation?.navigationType === 'traverse') {
      revealBrand();
      return;
    }
    if (navigation?.type !== 'navigate' || !document.referrer) return;
    const from = new URL(document.referrer);
    const publicPaths = ['/', '/metodo', '/privacidade', '/termos', '/assistente', '/entrar'];
    if (from.origin === location.origin && from.pathname !== location.pathname && publicPaths.includes(from.pathname)) {
      revealBrand();
    }
  }
  if ('onpagereveal' in window) {
    addEventListener('pagereveal', event => {
      if (!event.viewTransition) revealOnArrival();
    });
  } else {
    addEventListener('pageshow', event => revealOnArrival(event.persisted));
  }
})();
