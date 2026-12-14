const state = { activeView: 'overview', highContrast: false };
const views = [...document.querySelectorAll('[data-view-panel]')];
const navItems = [...document.querySelectorAll('.nav-item')];
const modal = document.querySelector('#modal');
const modalTitle = document.querySelector('#modalTitle');
const modalBody = document.querySelector('#modalBody');
const modalRequest = document.querySelector('#modalRequest');

function showView(viewName) {
  state.activeView = viewName;
  views.forEach((view) => view.classList.toggle('active', view.dataset.viewPanel === viewName));
  navItems.forEach((item) => item.classList.toggle('active', item.dataset.view === viewName));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openModal(request = 'Control-plane proposal') {
  modalTitle.textContent = 'Review before anything leaves';
  modalRequest.textContent = request;
  modalBody.textContent = 'This is a safe interface seam. It will create a proposal record only; it cannot send a message, trigger an agent, deploy code, or mutate money. Live actions remain disabled until the server-side Beast Manager bridge is connected.';
  modal.hidden = false;
}

function closeModal() { modal.hidden = true; }

navItems.forEach((item) => item.addEventListener('click', () => showView(item.dataset.view)));
document.querySelectorAll('[data-view-jump]').forEach((button) => button.addEventListener('click', () => showView(button.dataset.viewJump)));
document.querySelector('#commandButton')?.addEventListener('click', () => openModal('Direct BeastMausBot request'));
document.querySelector('#commandButtonAgents')?.addEventListener('click', () => openModal('Direct agent request'));
document.querySelector('#agentConnect')?.addEventListener('click', () => openModal('Secure OpenMausBot connection setup'));
document.querySelector('#connectionInfo')?.addEventListener('click', () => openModal('Configure OPENMAUSBOT_URL + OPENMAUSBOT_TOKEN'));
document.querySelectorAll('[data-action="review"]').forEach((button) => button.addEventListener('click', () => openModal(button.closest('.approval-item, .table-row, .board-card')?.querySelector('strong, h3')?.textContent || 'Approval request')));
document.querySelectorAll('[data-action="connect"]').forEach((button) => button.addEventListener('click', () => openModal('Secure connector request')));
document.querySelectorAll('[data-action="draft"]').forEach((button) => button.addEventListener('click', () => openModal('New delivery draft')));
document.querySelector('#modalClose')?.addEventListener('click', closeModal);
document.querySelector('#modalCancel')?.addEventListener('click', closeModal);
document.querySelector('#modalConfirm')?.addEventListener('click', () => {
  modalTitle.textContent = 'Proposal held safely';
  modalBody.textContent = 'The demo shell held this as a draft. No external call was made and no credential was accessed. When the Beast Manager bridge is connected, this action will enter the owner audit queue.';
  document.querySelector('#modalConfirm').textContent = 'Close';
  document.querySelector('#modalConfirm').onclick = closeModal;
});
modal?.addEventListener('click', (event) => { if (event.target === modal) closeModal(); });
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeModal(); });

document.querySelector('#pauseButton')?.addEventListener('click', (event) => {
  const button = event.currentTarget;
  const isPaused = button.dataset.paused === 'true';
  button.dataset.paused = String(!isPaused);
  button.textContent = isPaused ? 'PAUSE' : 'RESUME';
  button.style.color = isPaused ? 'var(--red)' : 'var(--green)';
  button.style.borderColor = isPaused ? 'var(--red)' : 'var(--green)';
  button.closest('.kill-switch').querySelector('small').textContent = isPaused ? 'Armed · owner only' : 'Demo pause state';
});

document.querySelector('#themeToggle')?.addEventListener('click', () => {
  state.highContrast = !state.highContrast;
  document.body.style.setProperty('--bg', state.highContrast ? '#020607' : '#071016');
  document.body.style.setProperty('--surface', state.highContrast ? '#0b171b' : '#101f26');
  document.body.style.setProperty('--line', state.highContrast ? '#36727b' : '#25414a');
});

// Future connection seam: production code should call server-side routes only.
// The browser must never receive OPENMAUSBOT_TOKEN.
window.BEAST_DASHBOARD = {
  mode: 'safe-demo',
  controlPlane: 'beast-manager',
  replyingAgent: 'beastmausbot',
  routes: { status: '/api/control-plane/status', proposal: '/api/control-plane/proposals', telegram: '/api/control-plane/telegram' },
  secrets: ['OPENMAUSBOT_URL', 'OPENMAUSBOT_TOKEN']
};
