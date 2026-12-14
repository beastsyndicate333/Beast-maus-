import {
  callBeastMausBot,
  methodNotAllowed,
  noStore,
  publicError,
  requestIsFromDashboard,
} from '../_lib/openmausbot.mjs';

const ALLOWED_TYPES = new Set(['bid_draft', 'content_draft', 'telegram_alert_draft', 'deployment_plan', 'agent_request']);
const MAX_BODY_BYTES = 16 * 1024;

export default async function handler(req, res) {
  noStore(res);
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  if (!requestIsFromDashboard(req)) return res.status(403).json({ error: 'origin_not_allowed' });
  if (process.env.CONTROL_PLANE_MODE && process.env.CONTROL_PLANE_MODE !== 'read_only') {
    return res.status(503).json({ error: 'proposal_mode_not_enabled' });
  }

  const proposal = normalizeProposal(req.body);
  if (!proposal.ok) return res.status(400).json({ error: proposal.error });

  try {
    const upstream = await callBeastMausBot('/api/control-plane/proposals', {
      method: 'POST',
      body: proposal.value,
    });
    return res.status(upstream.status).json({
      proposal: sanitizeResponse(upstream.data),
      status: 'pending_owner_review',
      execution: 'disabled',
      policyVersion: process.env.CONTROL_PLANE_POLICY_VERSION || 'beast-syndicate-lean-team-v1',
    });
  } catch (error) {
    const status = error.status || 502;
    return res.status(status).json(publicError(error));
  }
}

function normalizeProposal(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'invalid_json_body' };
  if (JSON.stringify(body).length > MAX_BODY_BYTES) return { ok: false, error: 'proposal_too_large' };
  if (!ALLOWED_TYPES.has(body.proposalType)) return { ok: false, error: 'proposal_type_not_allowed' };
  if (!body.target || typeof body.target !== 'object' || Array.isArray(body.target)) return { ok: false, error: 'target_required' };
  if (typeof body.reason !== 'string' || body.reason.trim().length < 3 || body.reason.length > 500) return { ok: false, error: 'reason_invalid' };

  return {
    ok: true,
    value: {
      proposalType: body.proposalType,
      source: typeof body.source === 'string' ? body.source.slice(0, 80) : 'founder_dashboard',
      target: pickTarget(body.target),
      reason: body.reason.trim(),
      draft: typeof body.draft === 'object' && body.draft !== null ? pickDraft(body.draft) : null,
      execution: 'disabled',
      status: 'pending_owner_review',
    },
  };
}

function pickTarget(target) {
  const safe = {};
  for (const key of ['opportunityId', 'draftId', 'agentId', 'deploymentId']) {
    if (typeof target[key] === 'string') safe[key] = target[key].slice(0, 160);
  }
  return safe;
}

function pickDraft(draft) {
  const safe = {};
  for (const key of ['title', 'content', 'summary']) {
    if (typeof draft[key] === 'string') safe[key] = draft[key].slice(0, 4000);
  }
  return safe;
}

function sanitizeResponse(data) {
  if (!data || typeof data !== 'object') return null;
  return {
    proposalId: typeof data.proposalId === 'string' ? data.proposalId : null,
    status: typeof data.status === 'string' ? data.status : 'pending_owner_review',
  };
}
