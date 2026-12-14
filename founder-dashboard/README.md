# Founder Dashboard

Private Beast Syndicate control-plane surface for the `founder-dashboard` Vercel project.

## Current status

This first rebuild is a dependency-free static dashboard. It is intentionally in **safe demo mode**: buttons create a local proposal-style interaction only and do not send Telegram messages, trigger agents, deploy code, publish content, mutate finance, or access credentials.

The UI reflects the repository's deny-by-default policy:

- Beast Manager / Chief of Staff is the control plane and owner approval gate.
- Opportunity Desk is read-only evidence and scoring.
- Delivery & Growth tracks work and produces drafts.
- Finance reads and reconciles; money mutations require owner approval.
- Platform reports health and prepares scoped administration; it has no wallet or finance authority.
- BeastMausBot is the planned replying/directing layer, not an approval actor.

## Future server-side seam

The browser is prepared to call narrow server-side routes:

- `GET /api/control-plane/status`
- `POST /api/control-plane/proposals`
- `GET /api/control-plane/telegram`

The server-side implementation should use `OPENMAUSBOT_URL` and `OPENMAUSBOT_TOKEN` only on the server. Never expose the token through a `NEXT_PUBLIC_*` variable, browser JavaScript, logs, or API responses.

Initial production posture should remain Preview-only until the backend URL, token, exact route allowlist, audit storage, and owner authentication are configured.
