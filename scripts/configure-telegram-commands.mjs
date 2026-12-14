const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
if (!token) {
  console.error('TELEGRAM_BOT_TOKEN is required in the local runtime environment.');
  process.exit(1);
}

const commands = [
  { command: 'status', description: 'Read-only BeastMausBot system status' },
  { command: 'feed', description: 'Read the latest alert feed' },
  { command: 'pause', description: 'Create a pause proposal for owner review' },
  { command: 'deploy', description: 'Create a deployment proposal for review' },
  { command: 'refund', description: 'Create a finance proposal for review' },
  { command: 'help', description: 'Show safe command guidance' },
];

const endpoint = `https://api.telegram.org/bot${token}`;
const response = await fetch(`${endpoint}/setMyCommands`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ commands }),
});
const body = await response.json().catch(() => ({}));
if (!response.ok || !body.ok) {
  console.error(`Telegram command registration failed: ${body.description ?? response.status}`);
  process.exit(1);
}

const verifyResponse = await fetch(`${endpoint}/getMyCommands`);
const verified = await verifyResponse.json().catch(() => ({}));
if (!verifyResponse.ok || !verified.ok) {
  console.error(`Telegram command verification failed: ${verified.description ?? verifyResponse.status}`);
  process.exit(1);
}

console.log(JSON.stringify({ ok: true, commands: verified.result }, null, 2));
