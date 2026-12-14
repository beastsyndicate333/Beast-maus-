#!/usr/bin/env node

/**
 * Read-only HTTPS verification for the Vercel dashboard -> OpenMausBot path.
 *
 * Required for the dashboard-proxy check:
 *   VERCEL_DASHBOARD_URL=https://your-dashboard.vercel.app
 *
 * Optional direct-origin check:
 *   OPENMAUSBOT_URL=https://maus-api.example.com
 *   OPENMAUSBOT_TOKEN=<paired token>
 *
 * The script never prints token values or response bodies.
 */

const timeoutMs = Number(process.env.CONNECTION_CHECK_TIMEOUT_MS || 10_000);
const dashboardUrl = process.env.VERCEL_DASHBOARD_URL?.trim();
const dashboardPath = process.env.VERCEL_STATUS_PATH?.trim() || "/api/beast/status";
const backendUrl = process.env.OPENMAUSBOT_URL?.trim();
const backendToken = process.env.OPENMAUSBOT_TOKEN?.trim();

function fail(message) {
  console.error(`FAIL: ${message}`);
  process.exitCode = 1;
}

function validateHttps(name, value, { allowLoopback = false } = {}) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} is not a valid URL`);
  }
  if (url.protocol !== "https:") {
    const loopback = allowLoopback && (url.hostname === "127.0.0.1" || url.hostname === "localhost");
    if (!loopback) throw new Error(`${name} must use HTTPS`);
  }
  return url;
}

function assertSafeText(text) {
  const forbidden = [
    /omb_sess_[A-Za-z0-9._-]+/i,
    /sk-or-[A-Za-z0-9._-]{12,}/i,
    /sk-[A-Za-z0-9._-]{16,}/i,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/i,
  ];
  return !forbidden.some((pattern) => pattern.test(text));
}

async function getJson(url, headers = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = performance.now();
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json", ...headers },
      redirect: "manual",
      signal: controller.signal,
    });
    const body = await response.text();
    return {
      status: response.status,
      ok: response.ok,
      contentType: response.headers.get("content-type") || "",
      latencyMs: Math.round(performance.now() - started),
      body,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function check(label, url, headers = {}) {
  try {
    const result = await getJson(url, headers);
    const safeBody = assertSafeText(result.body);
    const row = {
      label,
      url: new URL(url).origin + new URL(url).pathname,
      status: result.status,
      ok: result.ok,
      latencyMs: result.latencyMs,
      contentType: result.contentType,
      responseSafe: safeBody,
    };
    console.log(JSON.stringify(row));
    if (!safeBody) throw new Error("response contained a forbidden secret-like value");
    return result.ok;
  } catch (error) {
    const reason = error?.name === "AbortError" ? `timeout after ${timeoutMs}ms` : error?.message || String(error);
    console.log(JSON.stringify({ label, ok: false, error: reason }));
    return false;
  }
}

if (!dashboardUrl) {
  fail("set VERCEL_DASHBOARD_URL, for example https://beast-manager-private.vercel.app");
} else {
  try {
    const dashboard = validateHttps("VERCEL_DASHBOARD_URL", dashboardUrl);
    if (!dashboardPath.startsWith("/")) throw new Error("VERCEL_STATUS_PATH must start with '/'");
    const dashboardOk = await check("vercel-dashboard-proxy", new URL(dashboardPath, dashboard).toString());
    if (!dashboardOk) {
      fail("the Vercel dashboard proxy did not return a 2xx response; check dashboard auth, Vercel environment variables, and the backend route");
    }
  } catch (error) {
    fail(error.message);
  }
}

if (backendUrl || backendToken) {
  if (!backendUrl || !backendToken) {
    fail("set both OPENMAUSBOT_URL and OPENMAUSBOT_TOKEN for the direct-origin check, or set neither");
  } else {
    try {
      const backend = validateHttps("OPENMAUSBOT_URL", backendUrl, { allowLoopback: true });
      const backendHealth = new URL("/health", backend).toString();
      const backendOk = await check("openmausbot-origin", backendHealth, {
        Authorization: `Bearer ${backendToken}`,
      });
      if (!backendOk) {
        fail("the OpenMausBot origin did not return a 2xx response; check the tunnel, pairing token, and local runtime");
      }
    } catch (error) {
      fail(error.message);
    }
  }
} else {
  console.log(JSON.stringify({ label: "openmausbot-origin", skipped: true, reason: "OPENMAUSBOT_URL and OPENMAUSBOT_TOKEN not provided" }));
}

if (process.exitCode) {
  console.error("Connection verification failed.");
} else {
  console.error("Connection verification passed for all requested checks.");
}
