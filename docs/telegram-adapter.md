# BeastMausBot Telegram adapter

This repository now includes an opt-in Telegram long-polling adapter at `integrations/telegram/`.

## Safety posture

The adapter is disabled unless `TELEGRAM_POLLING_ENABLED=true`.

It accepts messages only when both the Telegram chat ID and Telegram user ID are allowlisted. It supports:

- `/status`: read-only BeastMausBot health.
- `/feed`: read-only alert feed.
- `/pause`, `/deploy`, and `/refund`: create pending proposals and reply that owner review is required.
- `/help`: safe command guidance.
- Any other slash command: also creates a pending proposal and replies that owner review is required.
- Ordinary non-command text: ignored.

It never treats a Telegram message as owner approval. It does not execute bids, messages, deployments, finance, wallet, credential, or agent-mutation actions.

## Runtime environment

Set these only on the computer or server running OpenMausBot:

```text
TELEGRAM_POLLING_ENABLED=true
TELEGRAM_BOT_TOKEN=<Telegram bot token>
TELEGRAM_ALLOWED_CHAT_IDS=<private chat ID>
TELEGRAM_ALLOWED_USER_IDS=<your Telegram user ID>

OPENMAUSBOT_URL=http://127.0.0.1:8799
OPENMAUSBOT_TOKEN=<dedicated local bridge token>

OPENMAUSBOT_STATUS_PATH=/api/health
OPENMAUSBOT_FEED_PATH=/api/control-plane/telegram
OPENMAUSBOT_PROPOSAL_PATH=/api/control-plane/proposals
TELEGRAM_REQUEST_TIMEOUT_MS=12000
```

`TELEGRAM_ALLOWED_CHAT_IDS` and `TELEGRAM_ALLOWED_USER_IDS` accept comma-separated values. Both are required. Do not put any of these values in GitHub, browser JavaScript, Vercel `NEXT_PUBLIC_*` variables, or Telegram messages.

The default feed and proposal paths are contracts for the Beast Manager control-plane adapter. If the local OpenMausBot runtime exposes different paths, set the three `OPENMAUSBOT_*_PATH` variables rather than changing the Telegram adapter.

## Register the Telegram command menu

Telegram command menus are registered through the Bot API, using the same result as entering commands through BotFather. After setting `TELEGRAM_BOT_TOKEN` in the local environment, run:

```bash
pnpm telegram:commands
```

The script registers and then verifies:

```text
/status
/feed
/pause
/deploy
/refund
/help
```

The script prints only the command list. It never prints the bot token.

## Start it

From the repository root:

```bash
pnpm telegram:poll
```

The process exits safely when polling is disabled. It handles `SIGINT` and `SIGTERM` and uses Telegram long polling with a bounded request timeout.

## User setup checklist

1. Create or identify the Telegram bot through BotFather.
2. Keep the bot token private and enter it only into the runtime environment.
3. Obtain your private Telegram user ID and the private chat ID where alerts should be accepted.
4. Set both allowlists. Do not use a public group until the identity and chat policy are understood.
5. Run OpenMausBot and confirm its local health endpoint.
6. Confirm that `/status` and `/feed` reply.
7. Send a non-allowlisted command from another account and confirm it is ignored.
8. Send an allowlisted command such as `/pause` and confirm it creates a proposal without executing anything.

Long polling is the initial transport. A webhook mode can be added later when the runtime has a stable authenticated HTTPS hostname.
