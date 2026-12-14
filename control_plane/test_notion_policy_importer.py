import json
import unittest

from .notion_policy_importer import NotionPage, PolicyValidationError, import_notion_page, validate_policy


BASE_POLICY = {
    "policyId": "test-policy",
    "version": 1,
    "mode": "deny-by-default",
    "enforcement": {
        "controlPlaneRequired": True,
        "promptIsNotAuthorization": True,
        "failClosedOnUnknownSelector": True,
        "failClosedOnUnknownRole": True,
        "globalPauseKillSwitch": True,
    },
    "roles": {
        "platform": {
            "description": "Platform health",
            "allow": ["mcp:vercel:list_projects"],
            "deny": ["mcp:vercel:create_deployment", "mcp:wallet:*"] ,
            "approvalRequired": ["mcp:vercel:create_deployment"],
        }
    },
    "dataBoundaries": {"secretValues": "never_return_or_log"},
}


def page(content: str) -> NotionPage:
    return NotionPage("page-1", "https://notion.example/page-1", "Architecture", "2026-12-14T09:21:01Z", content)


class NotionPolicyImporterTests(unittest.TestCase):
    def test_prose_only_page_stays_draft_and_cannot_activate(self):
        result = import_notion_page(page("Prompt instructions are not a security boundary."))
        self.assertEqual(result.status, "DRAFT")
        self.assertFalse(result.activation_allowed)
        self.assertIsNone(result.policy)
        self.assertTrue(result.blockers)

    def test_explicit_policy_block_is_validated_but_not_activated(self):
        content = "<!-- beast-manager-policy:start -->\n" + json.dumps(BASE_POLICY) + "\n<!-- beast-manager-policy:end -->"
        result = import_notion_page(page(content))
        self.assertEqual(result.status, "VALIDATED")
        self.assertFalse(result.activation_allowed)
        self.assertEqual(result.policy["policyId"], "test-policy")
        self.assertTrue(result.policy_hash.startswith("sha256:"))
        self.assertIn("Owner approval", result.blockers[0])

    def test_allow_deny_overlap_is_rejected(self):
        invalid = json.loads(json.dumps(BASE_POLICY))
        invalid["roles"]["platform"]["allow"].append("mcp:vercel:create_deployment")
        with self.assertRaisesRegex(PolicyValidationError, "allow/deny overlap"):
            validate_policy(invalid)

    def test_partial_wildcard_is_rejected(self):
        invalid = json.loads(json.dumps(BASE_POLICY))
        invalid["roles"]["platform"]["deny"] = ["mcp:vercel:*_write"]
        with self.assertRaisesRegex(PolicyValidationError, "invalid selector"):
            validate_policy(invalid)

    def test_wallet_access_is_rejected_even_when_allowlisted(self):
        invalid = json.loads(json.dumps(BASE_POLICY))
        invalid["roles"]["platform"]["allow"] = ["mcp:wallet:*"]
        with self.assertRaisesRegex(PolicyValidationError, "cannot allow wallet"):
            validate_policy(invalid)

    def test_missing_enforcement_flag_is_rejected(self):
        invalid = json.loads(json.dumps(BASE_POLICY))
        invalid["enforcement"]["globalPauseKillSwitch"] = False
        with self.assertRaisesRegex(PolicyValidationError, "globalPauseKillSwitch"):
            validate_policy(invalid)


if __name__ == "__main__":
    unittest.main()
