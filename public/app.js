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

document.querySelector('[data-copy-client-access]')?.addEventListener('click',async()=>{
 const input=document.querySelector('#client-access-link');
 const status=document.querySelector('[data-copy-client-status]');
 try{
  await navigator.clipboard.writeText(input.value);
  status.textContent='Link copiado.';
 }catch{
  input.focus();
  input.select();
  status.textContent='Link selecionado. Copie para compartilhar.';
 }
});

for(const toggle of document.querySelectorAll('[data-reset-password-toggle]')){
 const input=document.getElementById(toggle.getAttribute('aria-controls'));
 if(!input)continue;
 const update=()=>{
  const label=input.type==='password'?'Mostrar':'Ocultar';
  toggle.textContent=label;
  toggle.setAttribute('aria-label',label+' '+toggle.dataset.fieldLabel.toLowerCase());
 };
 toggle.hidden=false;
 update();
 toggle.addEventListener('click',()=>{
  input.type=input.type==='password'?'text':'password';
  update();
 });
}

const sidebarToggle = document.querySelector('[data-admin-sidebar-toggle]');
sidebarToggle?.addEventListener('click', () => {
  const shell = sidebarToggle.closest('.admin-shell');
  const collapsed = shell.classList.toggle('admin-sidebar-collapsed');
  sidebarToggle.setAttribute('aria-expanded', String(!collapsed));
});

if (sidebarToggle && document.documentElement.dataset.themeScope === 'crm-dashboard' && matchMedia('(max-width: 820px)').matches) {
  sidebarToggle.closest('.admin-shell').classList.add('admin-sidebar-collapsed');
  sidebarToggle.setAttribute('aria-expanded', 'false');
}
