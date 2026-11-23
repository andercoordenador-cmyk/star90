document.querySelectorAll('[data-demo]').forEach(button => {
  button.addEventListener('click', () => {
    document.querySelectorAll('[data-demo]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    const content = document.getElementById('demo-' + button.dataset.demo);
    document.getElementById('demo-content').replaceChildren(content.content.cloneNode(true));
  });
});
document.querySelectorAll('[data-copy]').forEach(button => {
  button.addEventListener('click', async () => {
    const status = button.parentElement.querySelector('[role=status]');
    try {
      await navigator.clipboard.writeText(document.getElementById(button.dataset.copy).value);
      status.textContent = button.dataset.copySuccess || 'Código Pix copiado.';
    } catch {
      status.textContent = button.dataset.copyFailure || 'Selecione e copie o código Pix no campo acima.';
    }
  });
});

document.querySelector('[data-print-report]')?.addEventListener('click', () => window.print());
