#!/usr/bin/env python3
"""Import and validate Beast Manager policy from a Notion page payload.

This module deliberately does not activate permissions. It accepts a normalized
Notion connector payload containing page metadata and markdown/text content,
extracts an explicit machine-readable policy block, and returns a validated
import result. Prose-only Notion pages remain DRAFT and cannot grant tools.

Expected policy block in a Notion page:

<!-- beast-manager-policy:start -->
{
  "policyId": "beast-syndicate-lean-team-v1",
  "version": 1,
  "mode": "deny-by-default",
  "enforcement": { ... },
  "roles": { ... }
}
<!-- beast-manager-policy:end -->

A fenced JSON block immediately following a `beast-manager-policy` marker is
also accepted. No third-party dependencies are required.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Mapping

SCHEMA_VERSION = 1
SELECTOR_RE = re.compile(r"^(?:\*|mcp:[^:]+:[^:*]+|mcp:[^:]+:\*)$")
JSON_BLOCK_RE = re.compile(
    r"<!--\s*beast-manager-policy:start\s*-->\s*(?P<body>\{.*?\})\s*<!--\s*beast-manager-policy:end\s*-->",
    re.DOTALL | re.IGNORECASE,
)
FENCED_BLOCK_RE = re.compile(
    r"(?:beast-manager-policy\s*\n)?```json\s*(?P<body>\{.*?\})\s*```",
    re.DOTALL | re.IGNORECASE,
)


class PolicyValidationError(ValueError):
    """Raised when a machine-readable policy violates a safety invariant."""


@dataclass(frozen=True)
class NotionPage:
    page_id: str
    url: str
    title: str
    last_edited_at: str
    content: str

    @classmethod
    def from_mapping(cls, value: Mapping[str, Any]) -> "NotionPage":
        page_id = str(value.get("id") or value.get("page_id") or "").strip()
        url = str(value.get("url") or "").strip()
        title = str(value.get("title") or "").strip()
        last_edited_at = str(
            value.get("last_edited_at")
            or value.get("last_edited_time")
            or value.get("page_last_edited_at")
            or ""
        ).strip()
        content = str(value.get("content") or value.get("text") or "")
        missing = [name for name, item in (("id", page_id), ("url", url), ("title", title), ("last_edited_at", last_edited_at)) if not item]
        if missing:
            raise PolicyValidationError(f"Notion page is missing required metadata: {', '.join(missing)}")
        if not content.strip():
            raise PolicyValidationError("Notion page has no content")
        return cls(page_id, url, title, last_edited_at, content)


@dataclass(frozen=True)
class ImportResult:
    status: str
    activation_allowed: bool
    source: dict[str, Any]
    policy: dict[str, Any] | None
    policy_hash: str | None
    blockers: list[str]
    warnings: list[str]

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _canonical_json(value: Mapping[str, Any]) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def _extract_policy_block(content: str) -> tuple[dict[str, Any] | None, list[str]]:
    warnings: list[str] = []
    match = JSON_BLOCK_RE.search(content) or FENCED_BLOCK_RE.search(content)
    if not match:
        return None, ["No explicit beast-manager-policy JSON block was found"]
    try:
        decoded = json.loads(match.group("body"))
    except json.JSONDecodeError as exc:
        raise PolicyValidationError(f"Policy JSON block is invalid: {exc.msg} at character {exc.pos}") from exc
    if not isinstance(decoded, dict):
        raise PolicyValidationError("Policy JSON block must contain an object")
    return decoded, warnings


def _require(mapping: Mapping[str, Any], key: str, context: str) -> Any:
    if key not in mapping:
        raise PolicyValidationError(f"{context} is missing required field '{key}'")
    return mapping[key]


def _string_list(value: Any, context: str) -> list[str]:
    if not isinstance(value, list) or any(not isinstance(item, str) for item in value):
        raise PolicyValidationError(f"{context} must be an array of strings")
    return value


def validate_policy(policy: Mapping[str, Any]) -> dict[str, Any]:
    """Validate and return a deep-copied policy manifest.

    The validator checks the invariants that protect the control plane from a
    prose or malformed policy accidentally widening permissions. It does not
    verify that external MCP tools actually exist; activation must perform a
    separate tools/list reconciliation and fail closed on unknown selectors.
    """

    result = json.loads(json.dumps(policy))
    if result.get("mode") != "deny-by-default":
        raise PolicyValidationError("policy.mode must be 'deny-by-default'")
    if result.get("version") != SCHEMA_VERSION:
        raise PolicyValidationError(f"policy.version must be {SCHEMA_VERSION}")
    if not isinstance(result.get("policyId"), str) or not result["policyId"].strip():
        raise PolicyValidationError("policyId must be a non-empty string")

    enforcement = _require(result, "enforcement", "policy")
    if not isinstance(enforcement, dict):
        raise PolicyValidationError("policy.enforcement must be an object")
    for flag in ("controlPlaneRequired", "promptIsNotAuthorization", "failClosedOnUnknownSelector", "failClosedOnUnknownRole", "globalPauseKillSwitch"):
        if enforcement.get(flag) is not True:
            raise PolicyValidationError(f"policy.enforcement.{flag} must be true")

    roles = _require(result, "roles", "policy")
    if not isinstance(roles, dict) or not roles:
        raise PolicyValidationError("policy.roles must be a non-empty object")

    for role_name, role in roles.items():
        if not isinstance(role_name, str) or not role_name.strip():
            raise PolicyValidationError("role names must be non-empty strings")
        if not isinstance(role, dict):
            raise PolicyValidationError(f"role '{role_name}' must be an object")
        for field in ("description", "allow", "deny", "approvalRequired"):
            _require(role, field, f"role '{role_name}'")
        if not isinstance(role["description"], str) or not role["description"].strip():
            raise PolicyValidationError(f"role '{role_name}'.description must be a non-empty string")
        allow = _string_list(role["allow"], f"role '{role_name}'.allow")
        deny = _string_list(role["deny"], f"role '{role_name}'.deny")
        approval = _string_list(role["approvalRequired"], f"role '{role_name}'.approvalRequired")
        for field, selectors in (("allow", allow), ("deny", deny), ("approvalRequired", approval)):
            for selector in selectors:
                if not SELECTOR_RE.fullmatch(selector):
                    raise PolicyValidationError(f"role '{role_name}'.{field} contains invalid selector '{selector}'")
        if "mcp:wallet:*" in allow:
            raise PolicyValidationError(f"role '{role_name}' cannot allow wallet access")
        overlap = sorted(set(allow).intersection(deny))
        if overlap:
            raise PolicyValidationError(f"role '{role_name}' has allow/deny overlap: {', '.join(overlap)}")
    data_boundaries = result.get("dataBoundaries")
    if data_boundaries is not None:
        if not isinstance(data_boundaries, dict):
            raise PolicyValidationError("policy.dataBoundaries must be an object")
        if data_boundaries.get("secretValues") == "returnable":
            raise PolicyValidationError("secret values may never be returnable")

    return result


def import_notion_page(page: NotionPage) -> ImportResult:
    policy, warnings = _extract_policy_block(page.content)
    source = {
        "provider": "notion",
        "page_id": page.page_id,
        "url": page.url,
        "title": page.title,
        "last_edited_at": page.last_edited_at,
        "imported_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }
    if policy is None:
        return ImportResult(
            status="DRAFT",
            activation_allowed=False,
            source=source,
            policy=None,
            policy_hash=None,
            blockers=["A machine-readable policy block is required before activation"],
            warnings=warnings,
        )

    validated = validate_policy(policy)
    digest = "sha256:" + hashlib.sha256(_canonical_json(validated).encode("utf-8")).hexdigest()
    return ImportResult(
        status="VALIDATED",
        activation_allowed=False,
        source=source,
        policy=validated,
        policy_hash=digest,
        blockers=["Owner approval and tools/list reconciliation are required before activation"],
        warnings=warnings,
    )


def _load_json(path: Path) -> Mapping[str, Any]:
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise PolicyValidationError(f"Input JSON is invalid: {exc.msg} at character {exc.pos}") from exc
    if not isinstance(loaded, dict):
        raise PolicyValidationError("Input must be a JSON object")
    return loaded


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, type=Path, help="Normalized Notion page payload JSON")
    parser.add_argument("--output", type=Path, help="Write the import result JSON to this path")
    args = parser.parse_args(argv)
    try:
        page = NotionPage.from_mapping(_load_json(args.input))
        result = import_notion_page(page).to_dict()
    except (OSError, PolicyValidationError) as exc:
        print(json.dumps({"status": "REJECTED", "activation_allowed": False, "error": str(exc)}, indent=2), file=sys.stderr)
        return 2
    rendered = json.dumps(result, indent=2, ensure_ascii=False) + "\n"
    if args.output:
        args.output.write_text(rendered, encoding="utf-8")
    else:
        print(rendered, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
