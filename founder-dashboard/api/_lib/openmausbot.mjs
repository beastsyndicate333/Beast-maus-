const DEFAULT_TIMEOUT_MS = 8000;
const MAX_RESPONSE_BYTES = 64 * 1024;

export class ControlPlaneError extends Error {
  constructor(code, status = 500) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

function configuredUrl() {
  const raw = process.env.OPENMAUSBOT_URL;
  if (!raw) throw new ControlPlaneError('backend_not_configured', 503);

  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new ControlPlaneError('backend_url_invalid', 503);
  }

  if (url.protocol !== 'https:' && process.env.NODE_ENV === 'production') {
    throw new ControlPlaneError('backend_url_must_use_https', 503);
  }
  return url;
}

function requestHeaders() {
  const token = process.env.OPENMAUSBOT_TOKEN;
  if (!token) throw new ControlPlaneError('backend_not_configured', 503);

  const headers = {
    accept: 'application/json',
    authorization: `Bearer ${token}`,
  };

  if (process.env.CLOUDFLARE_ACCESS_CLIENT_ID && process.env.CLOUDFLARE_ACCESS_CLIENT_SECRET) {
    headers['CF-Access-Client-Id'] = process.env.CLOUDFLARE_ACCESS_CLIENT_ID;
    headers['CF-Access-Client-Secret'] = process.env.CLOUDFLARE_ACCESS_CLIENT_SECRET;
  }
  return headers;
}

export async function callBeastMausBot(path, { method = 'GET', body } = {}) {
  const base = configuredUrl();
  const allowedPaths = new Set(['/health', '/api/control-plane/status', '/api/control-plane/telegram', '/api/control-plane/proposals']);
  if (!allowedPaths.has(path)) throw new ControlPlaneError('upstream_route_rejected', 500);

  const target = new URL(path, base);
  if (target.origin !== base.origin) throw new ControlPlaneError('upstream_route_rejected', 500);

  const controller = new AbortController();
  const timeoutMs = Number(process.env.CONTROL_PLANE_TIMEOUT_MS || DEFAULT_TIMEOUT_MS);
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers = requestHeaders();
    if (body !== undefined) headers['content-type'] = 'application/json';
    const response = await fetch(target, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      signal: controller.signal,
    });

    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength > MAX_RESPONSE_BYTES) throw new ControlPlaneError('upstream_response_too_large', 502);
    const text = await response.text();
    if (text.length > MAX_RESPONSE_BYTES) throw new ControlPlaneError('upstream_response_too_large', 502);

    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch { data = { status: 'non_json_upstream_response' }; }
    }
    return { status: response.status, data };
  } catch (error) {
    if (error instanceof ControlPlaneError) throw error;
    if (error?.name === 'AbortError') throw new ControlPlaneError('upstream_timeout', 504);
    throw new ControlPlaneError('beastmausbot_unavailable', 502);
  } finally {
    clearTimeout(timer);
  }
}

export function publicError(error) {
  const safe = error instanceof ControlPlaneError ? error : new ControlPlaneError('control_plane_error', 500);
  return { error: safe.code };
}

export function noStore(res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

export function methodNotAllowed(res, allowed) {
  res.setHeader('Allow', allowed.join(', '));
  return res.status(405).json({ error: 'method_not_allowed' });
}

export function requestIsFromDashboard(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  const configuredOrigins = (process.env.DASHBOARD_ALLOWED_ORIGINS || '')
    .split(',').map((value) => value.trim()).filter(Boolean);
  if (configuredOrigins.length === 0) return true;
  return configuredOrigins.includes(origin);
}
