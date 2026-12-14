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
    const upstream = await callBeastMausBot('/api/control-plane/telegram');
    const data = upstream.data && typeof upstream.data === 'object' ? upstream.data : {};
    const items = Array.isArray(data.items) ? data.items.slice(0, 50).map(sanitizeItem) : [];
    return res.status(upstream.status).json({ mode: 'alert_only', items });
  } catch (error) {
    const status = error.status || 502;
    return res.status(status).json(publicError(error));
  }
}

function sanitizeItem(item) {
  return {
    id: typeof item?.id === 'string' ? item.id.slice(0, 120) : null,
    timestamp: typeof item?.timestamp === 'string' ? item.timestamp : null,
    category: typeof item?.category === 'string' ? item.category.slice(0, 80) : 'alert',
    summary: typeof item?.summary === 'string' ? item.summary.slice(0, 500) : '',
    requiresApproval: item?.requiresApproval !== false,
  };
}
