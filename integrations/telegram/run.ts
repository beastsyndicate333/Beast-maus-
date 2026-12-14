import { TelegramAdapter, policyFromEnv, type ControlPlaneBridge, type TelegramClient, type TelegramUpdate } from './telegram-adapter.ts';

const env = process.env;

if (env.TELEGRAM_POLLING_ENABLED !== 'true') {
  console.error('Telegram polling is disabled. Set TELEGRAM_POLLING_ENABLED=true to enable it.');
  process.exit(0);
}

const token = required('TELEGRAM_BOT_TOKEN');
const baseUrl = required('OPENMAUSBOT_URL');
const openMausToken = required('OPENMAUSBOT_TOKEN');
const policy = policyFromEnv(env);
const timeoutMs = Number(env.TELEGRAM_REQUEST_TIMEOUT_MS || 12_000);

const telegram = createTelegramClient(token, timeoutMs);
const bridge = createControlPlaneBridge(baseUrl, openMausToken, timeoutMs, env);
const adapter = new TelegramAdapter(telegram, bridge, policy, { requestTimeoutMs: timeoutMs });
const controller = new AbortController();
process.once('SIGINT', () => controller.abort());
process.once('SIGTERM', () => controller.abort());

console.log(JSON.stringify({
  event: 'telegram_polling_started',
  mode: 'long_polling',
  allowedChats: policy.allowedChatIds.size,
  allowedUsers: policy.allowedUserIds.size,
  outbound: 'replies_to_allowlisted_commands_only',
}));
await adapter.run(controller.signal);

function required(name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function createTelegramClient(botToken: string, requestTimeoutMs: number): TelegramClient {
  const endpoint = `https://api.telegram.org/bot${botToken}`;
  return {
    async getUpdates({ offset, timeout, signal }) {
      const response = await fetch(`${endpoint}/getUpdates`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ timeout, ...(offset === undefined ? {} : { offset }) }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(requestTimeoutMs + timeout * 1000)]),
      });
      const body = await response.json().catch(() => null) as { ok?: boolean; result?: unknown; description?: string } | null;
      if (!response.ok || !body?.ok || !Array.isArray(body.result)) throw new Error(`telegram_get_updates_failed:${body?.description ?? response.status}`);
      return body.result as TelegramUpdate[];
    },
    async sendMessage({ chatId, text, signal }) {
      const response = await fetch(`${endpoint}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(requestTimeoutMs)]),
      });
      const body = await response.json().catch(() => null) as { ok?: boolean; description?: string } | null;
      if (!response.ok || !body?.ok) throw new Error(`telegram_send_failed:${body?.description ?? response.status}`);
    },
  };
}

function createControlPlaneBridge(baseUrl: string, token: string, requestTimeoutMs: number, environment: NodeJS.ProcessEnv): ControlPlaneBridge {
  const base = new URL(baseUrl);
  const statusPath = environment.OPENMAUSBOT_STATUS_PATH || '/api/health';
  const feedPath = environment.OPENMAUSBOT_FEED_PATH || '/api/control-plane/telegram';
  const proposalPath = environment.OPENMAUSBOT_PROPOSAL_PATH || '/api/control-plane/proposals';
  const allowedPaths = new Set([statusPath, feedPath, proposalPath]);

  async function call(path: string, init: RequestInit = {}): Promise<any> {
    if (!allowedPaths.has(path)) throw new Error('control_plane_path_not_allowed');
    const target = new URL(path, base);
    if (target.origin !== base.origin) throw new Error('control_plane_origin_not_allowed');
    const response = await fetch(target, {
      ...init,
      headers: { accept: 'application/json', authorization: `Bearer ${token}`, ...(init.body ? { 'content-type': 'application/json' } : {}) },
      cache: 'no-store',
      signal: init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(requestTimeoutMs)]) : AbortSignal.timeout(requestTimeoutMs),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`control_plane_${response.status}`);
    return body;
  }

  return {
    async status(signal) {
      const body = await call(statusPath, { signal });
      return { status: body.status ?? 'unknown', runtime: body.runtime, version: body.version, uptime: body.uptime };
    },
    async feed(signal) {
      const body = await call(feedPath, { signal });
      return Array.isArray(body.items) ? body.items.map((item: any) => ({ timestamp: item.timestamp, category: item.category, summary: String(item.summary ?? '').slice(0, 500) })) : [];
    },
    async proposal(input, signal) {
      const body = await call(proposalPath, { method: 'POST', signal, body: JSON.stringify({ proposalType: 'agent_request', source: 'telegram', target: { agentId: 'beastmausbot' }, reason: `Allowlisted Telegram command: ${input.command}`, draft: { args: input.args }, execution: 'disabled' }) });
      return { proposalId: body.proposal?.proposalId ?? body.proposalId, status: body.status ?? 'pending_owner_review' };
    },
  };
}
