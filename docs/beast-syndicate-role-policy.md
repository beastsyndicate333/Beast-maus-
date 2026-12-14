# Beast Syndicate lean-team MCP policy

This downstream policy pack defines least-privilege profiles for the private Beast Syndicate operations dashboard. It does not change the public `taskreaper.ai` storefront, `beast-reclaim`, credentials, or production deployments.

## Enforcement model

The policy is **deny-by-default**. A bot receives only the exact `mcp:<server>:<tool>` selectors in its role's `allow` list. The OpenMausBot **agent tool bridge is not an authorization boundary**; the underlying tool selection and the control plane must enforce this policy. Unknown roles and unknown selectors fail closed.

Approval is a second control. An allowed tool can still be held for owner approval, and an approval request from a bot, webhook, API caller, or another agent never counts as owner approval. All policy decisions and approval lifecycle events must be audited with redaction of credentials and secret material.

## Role boundaries

| Role | Allowed capability | Explicitly not allowed |
|---|---|---|
| Opportunity Desk | Read-only scouting, research, evidence, confidence, recommendation | Bids, trades, outbound contact, workflow mutation, finance, wallet |
| Delivery & Growth | Delivery tracking plus bid/client/marketing drafts | Sending bids, proposals, client messages, publishing, finance, platform administration |
| Finance | Sales reads, reconciliation, reporting | Wallet, GitHub/Vercel/n8n/Buffer administration, automatic refunds, payouts, payment links, payment-setting changes |
| Platform | GitHub, Vercel, n8n, integration and service health | Stripe/payment secrets, wallet, commercial approvals, outbound publishing |
| Owner/CEO | Dashboard reads and final approvals | Autonomous external, financial, wallet, or destructive execution |

The machine-readable source is [`config/beast-syndicate-role-policy.json`](../config/beast-syndicate-role-policy.json).

## Applying a profile to a bot

For each bot, open **Access → Tool selection → Custom selection**, enable **Only allow listed tools**, and paste one selector per line from the assigned role's `allow` list. Do not paste the role's `deny` entries into an allow-list profile. Keep connected-app grants limited to the same role boundary; a selector alone does not enable a server or grant an integration account.

Recommended approval mode is **Ask for approval** for every desk bot. The policy's `approvalRequired` list is an additional control-plane gate for mutations. Do not use `Approve for me` or `Full access` for these role bots. Stop active turns after narrowing a selection so tools already loaded by a running turn cannot continue to be used.

## Important mapping note

The `github`, `vercel`, `n8n`, `buffer`, and `stripe` entries are capability names for the configured MCP instances. Before activation, the control plane must discover the actual server/tool names and replace any capability selector that is not present with the exact case-sensitive selector returned by `tools/list`. A missing selector must select nothing; it must never fall back to a broader server wildcard.

The built-in `agents` selectors are based on the repository's documented tool names. High-risk built-ins such as `request_credential`, `vm_exec`, trigger mutation, room mutation, and coordination are excluded from desk roles.

## Activation checklist

1. Inventory the actual MCP instances and tool names; record server identity without exposing headers or tokens.
2. Create one bot per role, or assign one profile to an existing bot after recording its bot ID.
3. Set **Ask for approval**, enable only the exact allow-list, and restrict connected-app grants to the same role.
4. Verify denied calls fail closed and that no secret value appears in tool schemas, transcripts, logs, or dashboard responses.
5. Test approval bypasses: a bot, webhook, API caller, or agent must not be able to satisfy an owner approval.
6. Test the global pause/kill switch and confirm its audit event.
7. Keep this policy version and each applied bot profile in the audit record.

No external message, bid, proposal, post, refund, payout, payment link, credential change, deployment, or workflow execution should be performed merely because it appears in a draft or recommendation.
