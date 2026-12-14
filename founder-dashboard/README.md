# Founder Dashboard

Private Beast Syndicate control-plane surface for the `founder-dashboard` Vercel project.

## Current status

The dashboard is a static UI plus a narrow Vercel server-side bridge. It remains fail-closed and safe by default:

- `GET /api/control-plane/status` reads BeastMausBot health.
- `GET /api/control-plane/telegram` reads an alert-only feed.
- `POST /api/control-plane/proposals` creates a pending proposal only.
- No route sends Telegram messages, triggers agents, deploys code, publishes content, mutates finance, or accesses credentials from the browser.
- The browser never receives `OPENMAUSBOT_TOKEN`.
- Missing or invalid environment variables return a controlled error rather than attempting a fallback connection.

The UI reflects the repository's deny-by-default policy:

- Beast Manager / Chief of Staff is the control plane and owner approval gate.
- Opportunity Desk is read-only evidence and scoring.
- Delivery & Growth tracks work and produces drafts.
- Finance reads and reconciles; money mutations require owner approval.
- Platform reports health and prepares scoped administration; it has no wallet or finance authority.
- BeastMausBot is the planned replying/directing layer, not an approval actor.

## Server-side environment variables

Configure these in the Vercel project settings under Preview and Production separately:

```text
OPENMAUSBOT_URL=https://your-private-beastmaus-host.example.com
OPENMAUSBOT_TOKEN=<dedicated-paired-client-token>
CONTROL_PLANE_MODE=read_only
CONTROL_PLANE_POLICY_VERSION=beast-syndicate-lean-team-v1
CONTROL_PLANE_TIMEOUT_MS=8000
DASHBOARD_ALLOWED_ORIGINS=https://beast-media.vercel.app
```

Optional Cloudflare Access service-to-service variables:

```text
CLOUDFLARE_ACCESS_CLIENT_ID=<service-token-client-id>
CLOUDFLARE_ACCESS_CLIENT_SECRET=<service-token-client-secret>
```

Never create `NEXT_PUBLIC_OPENMAUSBOT_URL` or `NEXT_PUBLIC_OPENMAUSBOT_TOKEN`. Do not commit, print, return, or put these values into browser JavaScript, HTML, URLs, Telegram, or logs.

Use a separate paired token for Preview and Production. The token should be a dedicated dashboard client token, not a general administrator token.

## Files

- `api/_lib/openmausbot.mjs`: shared server-only fetch helper, timeout, route allowlist, origin check, and redacted errors.
- `api/control-plane/status.mjs`: read-only health endpoint.
- `api/control-plane/telegram.mjs`: sanitized alert-only feed endpoint.
- `api/control-plane/proposals.mjs`: validated proposal creation with execution explicitly disabled.
- `app.js`: browser calls only the narrow routes and falls back to safe-demo mode when the bridge is unavailable.

## User setup steps

1. Run BeastMausBot on the trusted computer and confirm its local health endpoint.
2. Publish only the BeastMausBot API through a named Cloudflare Tunnel or another authenticated HTTPS route. Do not publish Qwen, Ollama, llama.cpp, wallet, or database ports.
3. Pair a dedicated dashboard client token using the BeastMausBot pairing flow.
4. Add the variables above to Vercel Preview first. Keep Production unconfigured until Preview health is confirmed.
5. Test the Preview dashboard. It should change from safe demo to `LINKED · READ ONLY` only when the server-side status route succeeds.
6. Confirm that stopping BeastMausBot or removing the token produces an unavailable/fail-closed state.
7. Only after those checks should the owner decide whether to configure the Production variables.

The next approval-gated phase is intentionally not included here: separate owner-authenticated approval/rejection routes with an audit store, idempotency keys, policy evaluation, and a kill switch. The proposal route is not an execution route.
