# Run Qwen2.5-0.5B-Instruct locally

Qwen2.5-0.5B-Instruct is a small Apache 2.0 model that can run locally and expose an OpenAI-compatible chat endpoint. Use it for read-only Beast Manager scout parsing and scoring. Keep OpenRouter as an explicit, disabled-by-default fallback.

The model card recommends the Q4_K_M GGUF variant for local use. That file is about 491 MB. The Q5_K_M variant is about 522 MB and may produce slightly better output at a small memory cost.

## Runtime choice

Use Ollama when you want the shortest setup and a managed local model store. Use llama.cpp when you want direct control over the GGUF file, server flags, context size, and process supervision.

Both examples bind to loopback only. Do not expose either endpoint directly to the internet. The Beast Manager control plane must remain the only component that can route scout data to the model.

## Option A: Ollama

### Install Ollama

Follow the official installer for your operating system:

- Linux and macOS: [Ollama download](https://ollama.com/download)
- Windows: [Ollama download](https://ollama.com/download/windows)

On Linux, the official installer is:

```bash
curl -fsSL https://ollama.com/install.sh | sh
```

Start the local service if it is not already running:

```bash
ollama serve
```

Keep this process running in a separate terminal while testing. A system service is preferable for an always-on deployment.

### Pull Qwen

The Qwen GGUF model card provides this direct Ollama command:

```bash
ollama run hf.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF:Q4_K_M
```

The first run downloads the model. Exit the interactive prompt after the model loads with `Ctrl-D`, or keep it open for a quick manual test.

Create a short local alias if the full Hub name is inconvenient:

```bash
ollama cp hf.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF:Q4_K_M beast-scout-qwen
```

Confirm that the model is present:

```bash
ollama list
```

### Test Ollama's OpenAI-compatible endpoint

Ollama's local OpenAI-compatible endpoint is `http://127.0.0.1:11434/v1`. The API key value is required by some OpenAI clients, but Ollama ignores it for local requests.

```bash
curl -sS http://127.0.0.1:11434/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "beast-scout-qwen",
    "temperature": 0,
    "max_tokens": 160,
    "response_format": {"type": "json_object"},
    "messages": [
      {
        "role": "system",
        "content": "Return JSON only with keys title, category, budget, score_0_to_100, confidence_0_to_1, evidence, recommendation_status. Set recommendation_status to THRESHOLD_UNRESOLVED. Do not bid, submit, contact, or trigger external actions."
      },
      {
        "role": "user",
        "content": "Alert: AUD 250-750 Excel Book Copy Typing; category data; 42 bids; draft ready for BEAST review."
      }
    ]
  }' | jq .
```

Test from Python with the OpenAI client:

```bash
python3 -m venv .venv-qwen
. .venv-qwen/bin/activate
python -m pip install --upgrade pip openai
```

```python
import json
from openai import OpenAI

client = OpenAI(
    base_url="http://127.0.0.1:11434/v1/",
    api_key="ollama",
)

result = client.chat.completions.create(
    model="beast-scout-qwen",
    temperature=0,
    max_tokens=160,
    response_format={"type": "json_object"},
    messages=[
        {
            "role": "system",
            "content": (
                "Return JSON only with keys title, category, budget, "
                "score_0_to_100, confidence_0_to_1, evidence, "
                "recommendation_status. Set recommendation_status to "
                "THRESHOLD_UNRESOLVED. Do not trigger external actions."
            ),
        },
        {
            "role": "user",
            "content": "AUD 250-750 Excel Book Copy Typing; data; 42 bids; draft ready.",
        },
    ],
)

print(json.dumps(json.loads(result.choices[0].message.content), indent=2))
```

## Option B: llama.cpp

### Install llama.cpp

The Qwen model card documents the current `llama` application workflow. On Linux or macOS:

```bash
curl -LsSf https://llama.app/install.sh | sh
```

On Windows, install the package with WinGet:

```powershell
winget install llama.cpp
```

To build from source instead:

```bash
git clone https://github.com/ggml-org/llama.cpp.git
cd llama.cpp
cmake -B build
cmake --build build -j --target llama-app
```

### Start the OpenAI-compatible server

The Hub-backed command downloads the Q4_K_M model when needed and starts a local server:

```bash
llama serve \
  -hf Qwen/Qwen2.5-0.5B-Instruct-GGUF:Q4_K_M \
  --host 127.0.0.1 \
  --port 9931 \
  --alias beast-scout-qwen \
  --ctx-size 4096 \
  --parallel 1
```

If you built from source, use the binary path produced by your build. The older direct server form is:

```bash
./build/bin/llama-server \
  -hf Qwen/Qwen2.5-0.5B-Instruct-GGUF:Q4_K_M \
  --host 127.0.0.1 \
  --port 9931 \
  --alias beast-scout-qwen \
  --ctx-size 4096 \
  --parallel 1
```

The exact executable name may differ between llama.cpp releases. Run `llama --help` or `llama-server --help` if your installed package uses the older command layout.

### Test llama.cpp's endpoint

llama.cpp serves OpenAI-compatible chat completions at `http://127.0.0.1:9931/v1`.

```bash
curl -sS http://127.0.0.1:9931/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "beast-scout-qwen",
    "temperature": 0,
    "max_tokens": 160,
    "response_format": {"type": "json_object"},
    "messages": [
      {
        "role": "system",
        "content": "Return JSON only with keys title, category, budget, score_0_to_100, confidence_0_to_1, evidence, recommendation_status. Set recommendation_status to THRESHOLD_UNRESOLVED. Do not trigger external actions."
      },
      {
        "role": "user",
        "content": "AUD 250-750 Excel Book Copy Typing; data; 42 bids; draft ready."
      }
    ]
  }' | jq .
```

The llama.cpp server supports JSON mode and schema-constrained JSON on its chat-completions endpoint. Keep the schema validation in the Beast Manager as a second enforcement layer.

## Configure Beast-Maus

The existing Beast-Maus provider fleet supports OpenAI-compatible backends. Configure a separate local instance rather than replacing the existing OpenRouter instance.

Conceptual configuration:

```json
{
  "instances": {
    "beastScoutLocal": {
      "driver": "openai-compat",
      "displayName": "Beast Scout Local Qwen",
      "access": "api",
      "config": {
        "url": "http://127.0.0.1:11434/v1",
        "apiKeyEnv": "BEAST_SCOUT_LOCAL_API_KEY"
      },
      "environment": {
        "BEAST_SCOUT_LOCAL_API_KEY": "local-only"
      }
    }
  }
}
```

For llama.cpp, change the URL to `http://127.0.0.1:9931/v1`.

Do not commit a real credential. The local API key is only a compatibility placeholder and is ignored by Ollama and llama.cpp unless you add an authentication proxy. If an authentication proxy is added, keep its real secret in the runtime secret store.

Use the local instance only for the Opportunity Desk scoring worker. Do not give it access to Telegram, GitHub, Vercel, Stripe, Buffer, wallets, or deployment credentials.

## Opt-in OpenRouter fallback

The fallback must be explicit. A safe default is:

```text
primary: local Qwen endpoint
fallback: disabled
```

When fallback is deliberately enabled:

```text
primary: local Qwen endpoint
fallback: OpenRouter
fallback_on: local_endpoint_unavailable only
```

A model-quality response is not a reason to fail over. Do not fail over because the model returns a low score, low confidence, malformed JSON, or `THRESHOLD_UNRESOLVED`. Those cases must be recorded for review.

A fallback request must use a separate provider configuration and must never inherit Telegram or other external-action permissions.

## Scout response contract

The model output must validate against a narrow schema before it enters the control plane:

```json
{
  "title": "Excel Book Copy Typing",
  "category": "data",
  "budget": {
    "currency": "AUD",
    "min": 250,
    "max": 750
  },
  "score_0_to_100": 0,
  "confidence_0_to_1": 0.0,
  "evidence": [
    "The alert states category=data.",
    "The alert states 42 bids."
  ],
  "recommendation_status": "THRESHOLD_UNRESOLVED"
}
```

The control plane should reject the response when any of these conditions occurs:

- JSON parsing fails.
- A required field is missing.
- The score or confidence is outside its allowed range.
- Evidence contains facts not present in the source alert.
- `recommendation_status` is not `THRESHOLD_UNRESOLVED` while the owner threshold remains undefined.
- The model attempts to call a tool or request an external action.

## Local service hardening

Keep the server on loopback:

```text
127.0.0.1:11434  # Ollama
127.0.0.1:9931   # llama.cpp
```

Do not bind to `0.0.0.0` unless an authenticated reverse proxy and firewall rule are already in place. Do not publish the endpoint through Vercel, Telegram, a public tunnel, or a domain.

Run the model under a dedicated OS user when it becomes a persistent service. Give that user access only to its model cache, runtime directory, and logs. Keep model logs free of API keys, Telegram tokens, and full private credentials.

## Health checks

Ollama:

```bash
curl -fsS http://127.0.0.1:11434/api/tags | jq '.models[].name'
curl -fsS http://127.0.0.1:11434/v1/models | jq '.data[].id'
```

llama.cpp:

```bash
curl -fsS http://127.0.0.1:9931/health
curl -fsS http://127.0.0.1:9931/v1/models | jq '.data[].id'
```

The health check proves process availability. It does not activate permissions or approve external actions.

## Source references

- [Qwen2.5-0.5B-Instruct-GGUF model card](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF)
- [Ollama OpenAI compatibility](https://docs.ollama.com/api/openai-compatibility)
- [llama.cpp server documentation](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md)
- [Qwen2.5-0.5B-Instruct license and base model](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct)
