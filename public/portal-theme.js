(() => {
  const root = document.documentElement;
  const {themeArea,themeScope} = root.dataset;
  const key = 'star90-theme-' + themeArea + (themeScope ? '-' + themeScope : '');
  let theme = themeScope === 'crm-dashboard' ? 'light' : 'dark';

  try {
    const savedTheme = localStorage.getItem(key);
    if (savedTheme === 'light' || savedTheme === 'dark') theme = savedTheme;
  } catch {
    // The current page still supports changing themes without storage.
  }
  root.dataset.portalTheme = theme;

  document.addEventListener('DOMContentLoaded', () => {
    const select = document.getElementById('portal-theme');
    select.value = theme;
    select.closest('label').hidden = false;
    select.addEventListener('change', () => {
      const selected = select.value === 'light' ? 'light' : 'dark';
      root.dataset.portalTheme = selected;
      try {
        localStorage.setItem(key, selected);
      } catch {
        // The selected theme remains active for this page.
      }
    });
  }, {once: true});
})();
