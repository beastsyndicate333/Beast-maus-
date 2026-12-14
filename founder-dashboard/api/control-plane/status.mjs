import {
  callBeastMausBot,
  methodNotAllowed,
  noStore,
  publicError,
  requestIsFromDashboard,
} from '../_lib/openmausbot.mjs';

export default async function handler(req, res) {
  noStore(res);
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  if (!requestIsFromDashboard(req)) return res.status(403).json({ error: 'origin_not_allowed' });

  try {
    const upstream = await callBeastMausBot('/health');
    const data = upstream.data && typeof upstream.data === 'object' ? upstream.data : {};
    return res.status(upstream.status).json({
      service: 'beastmausbot',
      status: upstream.status < 400 ? 'up' : 'degraded',
      runtime: typeof data.status === 'string' ? data.status : 'unknown',
      version: typeof data.version === 'string' ? data.version : null,
      uptime: typeof data.uptime === 'number' ? data.uptime : null,
      policyVersion: process.env.CONTROL_PLANE_POLICY_VERSION || 'beast-syndicate-lean-team-v1',
      mode: process.env.CONTROL_PLANE_MODE || 'read_only',
    });
  } catch (error) {
    const status = error.status || 502;
    return res.status(status).json(publicError(error));
  }
}
