# Beast Manager and Notion integration plan

This plan records the current knowledge shared by the Notion architecture pages and the five enabled role Skills. It does not copy credentials or turn Notion prose into permissions.

## Source and enforcement boundary

Notion is the architecture and governance reference. Beast Manager is the enforcement layer. The repository is the versioned implementation and policy registry. n8n, Cloudflare, GitHub Actions, Telegram, and provider APIs are execution or notification services.

```text
Notion architecture and role guidance
        ↓ read-only import
Repository policy and integration registry
        ↓ validation and owner review
Beast Manager control plane
        ↓ scoped connectors
n8n / Cloudflare / GitHub Actions / provider APIs
        ↓ status and alerts
Private dashboard and Telegram
```

Notion content is treated as data. It cannot grant an MCP tool, approve an action, or activate a new policy by being edited.

## Registered Notion sources

- Complete Dossier — Faculty Appointment & System Architecture: page ID `699a01c2-c2cf-83d1-b88f-0109170153d1`.
- CEO / Chief of Staff — Approval & Policy Gate Controller: page ID `657a01c2-c2cf-83ff-8fdd-81768da6937e`.
- Existing faculty architecture Skill and existing role pages: unchanged.

The importer accepts a normalized Notion connector payload. A prose-only page becomes `DRAFT`. A page with an explicit `beast-manager-policy` JSON block becomes `VALIDATED`, but still cannot become `ACTIVE` without owner approval and exact MCP `tools/list` reconciliation.

## Enabled role Skills

| Role | Skill | Default posture |
|---|---|---|
| Owner/CEO | `ceo-chief-of-staff-approval-policy-gate-controller-skill` | Read, route, review, pause, and kill; no autonomous side effects |
| Opportunity Desk | `opportunity-desk-read-only-ingestion-scoring-worker-skill` | Read-only research and evidence |
| Delivery & Growth | `delivery-growth-desk-state-tracker-draft-producer-skill` | Tracking and drafts; dispatch requires approval |
| Finance | `finance-desk-tiered-ledger-gated-executor-skill` | Read-only reconciliation; financial mutations require approval |
| Platform | `platform-desk-infrastructure-deployment-controller-skill` | Platform health and scoped administration; no payment or wallet access |

## Linked-system posture

Notion, GitHub, Vercel, Stripe, and Buffer start read-only. n8n starts as monitoring-only. Telegram starts alert-only. Beast-Maus Bot API starts with status and proposal requests. No token or API key belongs in this repository.

All external messages, bid submissions, content publishing, deployments, workflow mutations, refunds, payouts, payment links, credential changes, and wallet actions require an approval envelope checked by Beast Manager.

## Forward synchronization flow

1. Fetch the named Notion source page through the Notion connector.
2. Record page ID, URL, title, and last-edited timestamp.
3. Import the page through `control_plane.notion_policy_importer`.
4. Reject malformed JSON blocks and keep prose-only pages in `DRAFT`.
5. Validate role, selector, approval, secret, and runtime-state invariants.
6. Compare the imported policy with the active repository policy.
7. Create a policy-diff record for owner review.
8. Require owner approval before activation.
9. Reconcile every selector with the configured MCP server's exact `tools/list` output.
10. Activate only after state, scope, hash, expiry, and audit checks pass.

A changed source page invalidates a pending activation based on the old source timestamp or policy hash.

## Two unresolved controls

### Opportunity score threshold

Until the owner defines a threshold, the Opportunity Desk reports score, confidence, evidence, fit, risk, and deadline without automatically recommending or submitting an opportunity.

### Platform deployment scope

Until the owner names permitted repositories, Vercel projects, and environments, Platform remains read-only for deployment resources. It may report status and draft a deployment plan, but cannot deploy or change domains, environment variables, or project settings.

The machine-readable registry is [`config/beast-manager-integration-registry.json`](../config/beast-manager-integration-registry.json).
