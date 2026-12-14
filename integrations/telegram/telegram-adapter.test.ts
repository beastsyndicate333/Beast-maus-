import { describe, expect, it, vi } from 'vitest';
import { TelegramAdapter, policyFromEnv, type ControlPlaneBridge, type TelegramClient } from './telegram-adapter.ts';

function fixtures() {
  const sent: Array<{ chatId: string; text: string }> = [];
  const telegram: TelegramClient = {
    getUpdates: vi.fn(async () => []),
    sendMessage: vi.fn(async ({ chatId, text }) => { sent.push({ chatId, text }); }),
  };
  const bridge: ControlPlaneBridge = {
    status: vi.fn(async () => ({ status: 'up', runtime: 'command-centre', version: 'test', uptime: 42 })),
    feed: vi.fn(async () => [{ timestamp: 'now', category: 'scout_alerts', summary: 'NEW QUEST x1' }]),
    proposal: vi.fn(async () => ({ proposalId: 'proposal-test-1', status: 'pending_owner_review' })),
  };
  return { sent, telegram, bridge };
}

describe('TelegramAdapter', () => {
  it('requires both chat and user allowlists', () => {
    expect(() => policyFromEnv({ TELEGRAM_ALLOWED_CHAT_IDS: '1' })).toThrow('TELEGRAM_ALLOWED_CHAT_IDS');
    expect(policyFromEnv({ TELEGRAM_ALLOWED_CHAT_IDS: '1', TELEGRAM_ALLOWED_USER_IDS: '2' })).toMatchObject({
      allowedChatIds: new Set(['1']),
      allowedUserIds: new Set(['2']),
    });
  });

  it('serves status and feed only to an approved sender', async () => {
    const { sent, telegram, bridge } = fixtures();
    const adapter = new TelegramAdapter(telegram, bridge, policyFromEnv({ TELEGRAM_ALLOWED_CHAT_IDS: '100', TELEGRAM_ALLOWED_USER_IDS: '200' }));
    const signal = new AbortController().signal;

    await adapter.handleUpdate({ update_id: 1, message: { message_id: 1, chat: { id: 100 }, from: { id: 200 }, text: '/status' } }, signal);
    await adapter.handleUpdate({ update_id: 2, message: { message_id: 2, chat: { id: 100 }, from: { id: 200 }, text: '/feed' } }, signal);
    await adapter.handleUpdate({ update_id: 3, message: { message_id: 3, chat: { id: 999 }, from: { id: 200 }, text: '/status' } }, signal);

    expect(sent).toHaveLength(2);
    expect(sent[0].text).toContain('STATUS');
    expect(sent[1].text).toContain('NEW QUEST x1');
    expect(bridge.status).toHaveBeenCalledOnce();
    expect(bridge.feed).toHaveBeenCalledOnce();
  });

  it('turns an unknown command into exactly one proposal record', async () => {
    const { sent, telegram, bridge } = fixtures();
    const adapter = new TelegramAdapter(telegram, bridge, policyFromEnv({ TELEGRAM_ALLOWED_CHAT_IDS: '100', TELEGRAM_ALLOWED_USER_IDS: '200' }));
    await adapter.handleUpdate({ update_id: 4, message: { message_id: 4, chat: { id: 100 }, from: { id: 200 }, text: '/pause now' } }, new AbortController().signal);

    expect(bridge.proposal).toHaveBeenCalledWith({ chatId: '100', userId: '200', command: '/pause', args: ['now'] }, expect.anything());
    expect(bridge.proposal).toHaveBeenCalledOnce();
    expect(bridge.status).not.toHaveBeenCalled();
    expect(bridge.feed).not.toHaveBeenCalled();
    expect(sent[0].text).toContain('PROPOSAL RECORDED');
    expect(sent[0].text).toContain('proposal-test-1');
    expect(sent[0].text).toContain('No external action was executed');
  });

  it('creates separate proposal records for each unknown command from an approved user', async () => {
    const { sent, telegram, bridge } = fixtures();
    const adapter = new TelegramAdapter(telegram, bridge, policyFromEnv({ TELEGRAM_ALLOWED_CHAT_IDS: '100', TELEGRAM_ALLOWED_USER_IDS: '200' }));
    const signal = new AbortController().signal;

    await adapter.handleUpdate({ update_id: 5, message: { message_id: 5, chat: { id: 100 }, from: { id: 200 }, text: '/deploy preview' } }, signal);
    await adapter.handleUpdate({ update_id: 6, message: { message_id: 6, chat: { id: 100 }, from: { id: 200 }, text: '/refund payment-1' } }, signal);

    expect(bridge.proposal).toHaveBeenCalledTimes(2);
    expect(bridge.proposal).toHaveBeenNthCalledWith(1, { chatId: '100', userId: '200', command: '/deploy', args: ['preview'] }, expect.anything());
    expect(bridge.proposal).toHaveBeenNthCalledWith(2, { chatId: '100', userId: '200', command: '/refund', args: ['payment-1'] }, expect.anything());
    expect(sent).toHaveLength(2);
    expect(sent.every((message) => message.text.includes('No external action was executed'))).toBe(true);
  });

  it('rejects an unallowed user ID before proposal creation or reply', async () => {
    const { sent, telegram, bridge } = fixtures();
    const adapter = new TelegramAdapter(telegram, bridge, policyFromEnv({ TELEGRAM_ALLOWED_CHAT_IDS: '100', TELEGRAM_ALLOWED_USER_IDS: '200' }));

    await adapter.handleUpdate({ update_id: 7, message: { message_id: 7, chat: { id: 100 }, from: { id: 999 }, text: '/pause now' } }, new AbortController().signal);

    expect(bridge.proposal).not.toHaveBeenCalled();
    expect(bridge.status).not.toHaveBeenCalled();
    expect(bridge.feed).not.toHaveBeenCalled();
    expect(telegram.sendMessage).not.toHaveBeenCalled();
    expect(sent).toHaveLength(0);
  });
});
