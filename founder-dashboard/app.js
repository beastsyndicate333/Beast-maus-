const state = {
  activeView: 'overview',
  highContrast: false,
  live: false,
  currentRequest: 'Control-plane proposal',
};

const views = [...document.querySelectorAll('[data-view-panel]')];
const navItems = [...document.querySelectorAll('.nav-item')];
const modal = document.querySelector('#modal');
const modalTitle = document.querySelector('#modalTitle');
const modalBody = document.querySelector('#modalBody');
const modalRequest = document.querySelector('#modalRequest');
const connectionBanner = document.querySelector('#connectionBanner');
const connectionState = document.querySelector('#connectionState');
const connectionMessage = document.querySelector('#connectionMessage');
const healthDot = document.querySelector('#healthDot');
const healthStatus = document.querySelector('#healthStatus');
const healthRuntime = document.querySelector('#healthRuntime');
const healthUptime = document.querySelector('#healthUptime');
const healthPolicy = document.querySelector('#healthPolicy');

function setHealth({ status = 'UNAVAILABLE', runtime = 'Bridge unavailable', uptime = null, policy = 'READ ONLY', live = false } = {}) {
  if (healthStatus) healthStatus.textContent = status;
  if (healthRuntime) healthRuntime.textContent = runtime;
  if (healthUptime) healthUptime.textContent = typeof uptime === 'number' ? formatUptime(uptime) : '—';
  if (healthPolicy) healthPolicy.textContent = policy.replaceAll('_', ' ').toUpperCase();
  healthDot?.classList.remove('green', 'amber', 'muted', 'red');
  healthDot?.classList.add(live ? 'green' : status === 'CHECKING' ? 'amber' : 'muted');
}

function formatUptime(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function showView(viewName) {
  state.activeView = viewName;
  views.forEach((view) => view.classList.toggle('active', view.dataset.viewPanel === viewName));
  navItems.forEach((item) => item.classList.toggle('active', item.dataset.view === viewName));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openModal(request = 'Control-plane proposal') {
  state.currentRequest = request;
  modalTitle.textContent = 'Review before anything leaves';
  modalRequest.textContent = request;
  modalBody.textContent = state.live
    ? 'This will create a pending proposal through Beast Manager. It cannot send a message, trigger an agent, deploy code, or mutate money.'
    : 'This is a safe interface seam. It will create a local proposal-style interaction only while the server-side bridge is unavailable.';
  modal.hidden = false;
}

function closeModal() { modal.hidden = true; }

async function readStatus() {
  setHealth({ status: 'CHECKING', runtime: 'Waiting for BeastMausBot bridge' });
  try {
    const response = await fetch('/api/control-plane/status', { headers: { accept: 'application/json' }, cache: 'no-store' });
    const data = await response.json();
    state.live = response.ok && data.status === 'up';
    setHealth({
      status: state.live ? 'OPERATIONAL' : 'DEGRADED',
      runtime: data.runtime || 'Bridge returned an unavailable state',
      uptime: data.uptime,
      policy: data.mode || 'read_only',
      live: state.live,
    });
    if (state.live) {
      connectionBanner?.classList.add('connected');
      if (connectionBanner) connectionBanner.querySelector('strong').textContent = 'BeastMausBot bridge connected.';
      if (connectionMessage) connectionMessage.textContent = 'Read-only status is live. Telegram and external actions remain approval-gated.';
      if (connectionState) connectionState.textContent = 'LINKED · READ ONLY';
    } else if (connectionState) {
      connectionState.textContent = 'BRIDGE UNAVAILABLE';
    }
  } catch {
    state.live = false;
    setHealth({ status: 'UNAVAILABLE', runtime: 'No live bridge response' });
    if (connectionState) connectionState.textContent = 'BRIDGE UNAVAILABLE';
  }
}

async function createProposal() {
  if (!state.live) {
    modalTitle.textContent = 'Proposal held safely';
    modalBody.textContent = 'The bridge is not configured, so this stayed local to the demo shell. No external call was made and no credential was accessed.';
    document.querySelector('#modalConfirm').textContent = 'Close';
    document.querySelector('#modalConfirm').onclick = closeModal;
    return;
  }

  const response = await fetch('/api/control-plane/proposals', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      proposalType: 'agent_request',
      source: 'founder_dashboard',
      target: { agentId: 'beastmausbot' },
      reason: `Owner requested review: ${state.currentRequest}`,
      draft: { title: state.currentRequest },
    }),
  });

  const data = await response.json().catch(() => ({}));
  modalTitle.textContent = response.ok ? 'Proposal queued for owner review' : 'Proposal was not queued';
  modalBody.textContent = response.ok
    ? `Beast Manager recorded a pending proposal${data.proposal?.proposalId ? ` (${data.proposal.proposalId})` : ''}. Execution remains disabled.`
    : `The bridge rejected the request safely: ${data.error || 'unknown_error'}.`;
  document.querySelector('#modalConfirm').textContent = 'Close';
  document.querySelector('#modalConfirm').onclick = closeModal;
}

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
document.querySelector('#modalConfirm')?.addEventListener('click', createProposal);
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

// The browser only calls narrow server-side routes. It never receives OPENMAUSBOT_TOKEN.
window.BEAST_DASHBOARD = {
  mode: 'safe-demo-with-readonly-bridge',
  controlPlane: 'beast-manager',
  replyingAgent: 'beastmausbot',
  routes: { status: '/api/control-plane/status', proposal: '/api/control-plane/proposals', telegram: '/api/control-plane/telegram' },
};

readStatus();
