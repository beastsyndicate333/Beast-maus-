# Connect a Vercel dashboard to local OpenMausBot

Use Vercel as the private browser dashboard and keep OpenMausBot on the local computer that owns the agent processes, model runtime, credentials, and SQLite data.

```text
iPhone or desktop browser
        ↓ HTTPS
Private Vercel dashboard
        ↓ server-side API request
Cloudflare Tunnel or another authenticated HTTPS route
        ↓
OpenMausBot on 127.0.0.1:8799
        ↓
Beast Manager, agents, approvals, and local Qwen
```

The browser must never receive the OpenMausBot bearer token. The Vercel dashboard calls OpenMausBot from a server-side route, and the route returns only the narrow data needed by the UI.

## Choose the transport

### Recommended: Cloudflare Tunnel

Cloudflare Tunnel is the simplest route when Vercel must reach a computer behind a home router. `cloudflared` makes an outbound connection, so the home router does not need an inbound port forwarded.

Use a named tunnel with a hostname you control for a durable setup. A Quick Tunnel is suitable only for a short test because its URL is temporary.

### Private-network alternative: Tailscale

Tailscale is appropriate when the dashboard backend can run inside the same tailnet. Standard Vercel serverless functions do not automatically join your tailnet, so this route normally needs a separate relay or a backend service that is already inside Tailscale.

Do not put a Tailscale private IP in a browser-facing Vercel page.

## Prepare OpenMausBot locally

Run OpenMausBot on the local computer. Keep its harness bound to loopback.

```bash
npx openmausbot setup
npx openmausbot serve
```

Confirm that the local service answers on the port shown by the command. The normal harness port is `127.0.0.1:8799`.

```bash
curl -fsS http://127.0.0.1:8799/health
```

If the repository version supports the built-in tunnel path, this is the shortest setup:

```bash
npx openmausbot serve --tunnel
```

Follow the HTTPS address and pairing instructions printed by OpenMausBot. If you use your own Cloudflare Tunnel, continue with the next section and publish the local service yourself.

## Create a named Cloudflare Tunnel

Install `cloudflared` using [Cloudflare's official installation instructions](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/).

Authenticate the local computer:

```bash
cloudflared tunnel login
```

Create a named tunnel:

```bash
cloudflared tunnel create beast-maus-local
```

Create a configuration directory and file. Replace `maus-api.example.com` with a hostname in your Cloudflare zone.

```bash
sudo install -d -m 750 /etc/cloudflared
sudo cp ~/.cloudflared/<TUNNEL-UUID>.json /etc/cloudflared/
sudo chmod 600 /etc/cloudflared/<TUNNEL-UUID>.json
sudo tee /etc/cloudflared/config.yml >/dev/null <<'YAML'
tunnel: <TUNNEL-UUID>
credentials-file: /etc/cloudflared/<TUNNEL-UUID>.json

ingress:
  - hostname: maus-api.example.com
    service: http://127.0.0.1:8799
  - service: http_status:404
YAML
```

Create the DNS route:

```bash
cloudflared tunnel route dns beast-maus-local maus-api.example.com
```

Start the tunnel in the foreground for the first test:

```bash
cloudflared tunnel run beast-maus-local
```

From another machine, test only the health endpoint:

```bash
curl -fsS https://maus-api.example.com/health
```

After testing, install `cloudflared` as a service so it restarts with the computer. Follow [Cloudflare's service instructions](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/configure-tunnels/local-management/as-a-service/).

The OpenMausBot process and the tunnel must both be running. The tunnel does not start the agent runtime.

## Protect the HTTPS route

Use at least two layers:

1. Cloudflare Access or an equivalent identity policy on the hostname.
2. OpenMausBot bearer-token authentication at the API layer.

If Cloudflare Access is enabled, configure it so the Vercel server-side request can authenticate without putting a user session token in browser JavaScript. Use a service token or a server-to-server identity method supported by your Cloudflare plan.

Do not make the OpenMausBot API public without authentication. Do not use a shared URL as the only secret.

## Pair a dedicated OpenMausBot client

Use the OpenMausBot pairing flow to create a client token. The pairing code is single-use.

```bash
npx openmausbot pair
```

If the runtime exposes the pairing API, the flow is equivalent to:

```bash
curl -X POST http://127.0.0.1:8799/api/auth/pair \
  -H 'content-type: application/json' \
  --data '{"code":"YOUR-ONE-TIME-CODE","label":"Beast Manager Vercel Dashboard"}'
```

Treat the returned token as a secret. Do not commit it, put it in a public Vercel variable, place it in a `NEXT_PUBLIC_` variable, or include it in client-side HTML.

Revoke the token in OpenMausBot device settings when the dashboard is retired or compromised.

## Configure Vercel server-side variables

In the Vercel project settings, add these variables to the server-side environment only:

```text
OPENMAUSBOT_URL=https://maus-api.example.com
OPENMAUSBOT_TOKEN=<paired-token>
```

Use separate values for Preview and Production. Start with Preview only while the Platform deployment scope is unresolved.

Do not add these variables to:

```text
NEXT_PUBLIC_OPENMAUSBOT_URL
NEXT_PUBLIC_OPENMAUSBOT_TOKEN
```

A URL can be public if the API is independently protected, but keeping it server-side avoids making the backend contract part of the browser bundle.

## Add a narrow Vercel API proxy

The Vercel dashboard should expose specific server-side routes rather than a general-purpose proxy. A minimal Next.js route might look like this:

```ts
// app/api/beast/status/route.ts
import { NextResponse } from "next/server";

export async function GET() {
  const baseUrl = process.env.OPENMAUSBOT_URL;
  const token = process.env.OPENMAUSBOT_TOKEN;

  if (!baseUrl || !token) {
    return NextResponse.json({ error: "backend_not_configured" }, { status: 503 });
  }

  const upstream = await fetch(`${baseUrl}/health`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });

  const body = await upstream.text();
  return new NextResponse(body, {
    status: upstream.status,
    headers: { "content-type": "application/json" },
  });
}
```

Add authentication for the dashboard before exposing this route. The dashboard login is separate from the OpenMausBot token.

Create additional routes only for defined read operations, such as:

```text
GET /api/beast/status
GET /api/beast/bots
GET /api/beast/feed
GET /api/beast/approvals
```

Do not implement a route such as:

```text
POST /api/proxy?path=<arbitrary-path>
```

That pattern turns the Vercel project into an unrestricted backend proxy and bypasses the least-privilege policy.

## Keep the first deployment read-only

The current Beast Manager policy starts with this posture:

- Vercel: read-only status and dashboard access.
- OpenMausBot: status and proposal requests.
- Telegram: alert-only.
- Opportunity Desk: evidence, score, and confidence only.
- Finance: read-only reconciliation.
- Platform: no deployments, domains, environment variables, or project-setting mutations.

The Vercel dashboard may display an approval button, but the backend must validate the approval envelope before any action. A UI button is not an authorization boundary.

## Keep Qwen local to the backend

If using Ollama:

```text
OpenMausBot host → http://127.0.0.1:11434/v1
```

If using llama.cpp:

```text
OpenMausBot host → http://127.0.0.1:9931/v1
```

Do not publish either local model endpoint through Cloudflare or Vercel. Only OpenMausBot should call the model.

The browser path should be:

```text
Browser → Vercel dashboard → OpenMausBot → local Qwen
```

## Deployment checks

Run these checks before using the dashboard:

```bash
# Local OpenMausBot health
curl -fsS http://127.0.0.1:8799/health

# HTTPS route health
curl -fsS https://maus-api.example.com/health

# Vercel dashboard proxy health
curl -fsS https://<vercel-project-domain>/api/beast/status
```

The responses should not contain:

- `OPENMAUSBOT_TOKEN`
- Telegram bot tokens
- Qwen or Alibaba API keys
- OpenRouter keys
- wallet keys
- full local file paths
- unrestricted tool lists

Test the following failure cases:

- Stop OpenMausBot and confirm the dashboard reports backend unavailable.
- Stop `cloudflared` and confirm the dashboard reports backend unavailable.
- Remove the Vercel token and confirm the proxy returns `503`.
- Send an unauthenticated request and confirm it returns `401` or `403`.
- Try an unlisted proxy path and confirm it is rejected.

## Operating rules

Keep OpenMausBot and `cloudflared` on the same trusted computer. Keep the computer awake if local agents or local Qwen must operate continuously.

Use a dedicated hostname for the backend API. Do not reuse the public Taskreaper storefront hostname.

Do not change `taskreaper.ai` or `beast-reclaim`. Do not merge the private dashboard branch into `main` until the access model and deployment scope are approved.

## References

- [OpenMausBot self-hosting guide](./self-hosting.md)
- [OpenMausBot MCP authentication](./mcp-server.md)
- [Beast Manager and Notion integration plan](./beast-manager-notion-integration-plan.md)
- [Cloudflare Tunnel setup](https://developers.cloudflare.com/tunnel/get-started/)
- [Cloudflare Tunnel service installation](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/configure-tunnels/local-management/as-a-service/)
