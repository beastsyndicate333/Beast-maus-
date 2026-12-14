export type TelegramUpdate = {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number | string; type?: string };
    from?: { id: number | string; is_bot?: boolean };
    text?: string;
  };
};

export type TelegramClient = {
  getUpdates(input: { offset?: number; timeout: number; signal: AbortSignal }): Promise<TelegramUpdate[]>;
  sendMessage(input: { chatId: string; text: string; signal: AbortSignal }): Promise<void>;
};

export type ControlPlaneBridge = {
  status(signal: AbortSignal): Promise<{ status: string; runtime?: string; version?: string | null; uptime?: number | null }>;
  feed(signal: AbortSignal): Promise<Array<{ timestamp?: string | null; category?: string; summary: string }>>;
  proposal(input: { chatId: string; userId: string; command: string; args: string[] }, signal: AbortSignal): Promise<{ proposalId?: string | null; status: string }>;
};

export type TelegramPolicy = {
  allowedChatIds: Set<string>;
  allowedUserIds: Set<string>;
  maxReplyChars: number;
};

export function parseIdAllowlist(raw: string | undefined): Set<string> {
  return new Set((raw ?? '').split(',').map((value) => value.trim()).filter(Boolean));
}

export function policyFromEnv(env: NodeJS.ProcessEnv = process.env): TelegramPolicy {
  const allowedChatIds = parseIdAllowlist(env.TELEGRAM_ALLOWED_CHAT_IDS);
  const allowedUserIds = parseIdAllowlist(env.TELEGRAM_ALLOWED_USER_IDS);
  if (allowedChatIds.size === 0 || allowedUserIds.size === 0) {
    throw new Error('TELEGRAM_ALLOWED_CHAT_IDS and TELEGRAM_ALLOWED_USER_IDS are required');
  }
  return { allowedChatIds, allowedUserIds, maxReplyChars: 3500 };
}

export class TelegramAdapter {
  private offset: number | undefined;
  private readonly telegram: TelegramClient;
  private readonly controlPlane: ControlPlaneBridge;
  private readonly policy: TelegramPolicy;

  constructor(
    telegram: TelegramClient,
    controlPlane: ControlPlaneBridge,
    policy: TelegramPolicy,
    options: { requestTimeoutMs?: number } = {},
  ) {
    this.telegram = telegram;
    this.controlPlane = controlPlane;
    this.policy = policy;
    void options;
  }

  async run(signal: AbortSignal): Promise<void> {
    while (!signal.aborted) {
      try {
        const updates = await this.telegram.getUpdates({ offset: this.offset, timeout: 25, signal });
        for (const update of updates) {
          this.offset = update.update_id + 1;
          await this.handleUpdate(update, signal);
        }
      } catch (error) {
        if (signal.aborted) return;
        console.error(JSON.stringify({ event: 'telegram_poll_error', error: safeError(error) }));
        await sleep(3000, signal);
      }
    }
  }

  async handleUpdate(update: TelegramUpdate, signal: AbortSignal): Promise<void> {
    const message = update.message;
    const text = message?.text?.trim();
    if (!message || !text || message.from?.is_bot) return;

    const chatId = String(message.chat.id);
    const userId = String(message.from?.id ?? '');
    if (!this.policy.allowedChatIds.has(chatId) || !this.policy.allowedUserIds.has(userId)) {
      console.warn(JSON.stringify({ event: 'telegram_rejected_sender', chatId, userId }));
      return;
    }

    const [rawCommand, ...args] = text.split(/\s+/);
    const command = rawCommand.split('@')[0].toLowerCase();
    const reply = await this.command(command, args, chatId, userId, signal);
    if (reply) await this.sendReply(chatId, reply, signal);
  }

  private async command(command: string, args: string[], chatId: string, userId: string, signal: AbortSignal): Promise<string> {
    if (command === '/status') {
      const status = await this.controlPlane.status(signal);
      return [
        'STATUS',
        `Runtime: ${status.status}`,
        `Service: ${status.runtime ?? 'unknown'}`,
        `Version: ${status.version ?? 'unknown'}`,
        `Mode: alert-only / proposal-gated`,
      ].join('\n');
    }

    if (command === '/feed') {
      const items = await this.controlPlane.feed(signal);
      if (items.length === 0) return 'FEED\nNo alert items are available.';
      return ['FEED (latest 6)', ...items.slice(-6).map((item) => [
        item.timestamp ?? 'unknown time',
        `[${item.category ?? 'alert'}]`,
        item.summary,
      ].join(' '))].join('\n');
    }

    if (command.startsWith('/')) {
      const proposal = await this.controlPlane.proposal({ chatId, userId, command, args }, signal);
      return [
        'PROPOSAL RECORDED',
        `Command: ${command}`,
        `Status: ${proposal.status}`,
        `ID: ${proposal.proposalId ?? 'pending'}`,
        'No external action was executed. Owner review is required in the Founder Dashboard.',
      ].join('\n');
    }

    return '';
  }

  private async sendReply(chatId: string, text: string, signal: AbortSignal): Promise<void> {
    await this.telegram.sendMessage({ chatId, text: text.slice(0, this.policy.maxReplyChars), signal });
  }
}

function safeError(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 240) : 'unknown_error';
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(timer); reject(new Error('aborted')); }, { once: true });
  });
}
