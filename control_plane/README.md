# Control-plane policy helpers

`notion_policy_importer.py` imports a normalized Notion page payload and validates an explicit machine-readable Beast Manager policy block. It is intentionally fail-closed:

- Ordinary Notion prose is returned as `DRAFT`.
- A valid machine-readable block is returned as `VALIDATED`, never `ACTIVE`.
- Owner approval and exact MCP `tools/list` reconciliation are required before activation.
- Prompt text, Notion prose, webhooks, and API callers cannot grant permissions.
- Secret values are not read, returned, or logged by this module.

## Input contract

The CLI accepts JSON with these fields:

```json
{
  "id": "notion-page-id",
  "url": "https://app.notion.com/p/example",
  "title": "CEO / Chief of Staff policy",
  "last_edited_at": "2026-12-14T09:21:01Z",
  "content": "Notion-flavored Markdown or normalized page text"
}
```

The content must contain an explicit block:

```text
<!-- beast-manager-policy:start -->
{ ... policy manifest ... }
<!-- beast-manager-policy:end -->
```

Run it from the repository root:

```bash
python3 -m control_plane.notion_policy_importer \
  --input notion-page.json \
  --output policy-import.json
```

A `VALIDATED` result is an import proposal. A separate control-plane activation step must verify the source version, compare the policy diff, reconcile actual MCP tools, obtain owner approval, and record the activation event.
