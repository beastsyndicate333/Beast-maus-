import json
import unittest
from pathlib import Path

from .notion_policy_importer import NotionPage, import_notion_page


ROOT = Path(__file__).resolve().parents[1]
REGISTRY = ROOT / "config" / "beast-manager-integration-registry.json"
POLICY = ROOT / "config" / "beast-syndicate-role-policy.json"
EXPECTED_SKILLS = {
    "ceo-chief-of-staff-approval-policy-gate-controller-skill",
    "opportunity-desk-read-only-ingestion-scoring-worker-skill",
    "delivery-growth-desk-state-tracker-draft-producer-skill",
    "finance-desk-tiered-ledger-gated-executor-skill",
    "platform-desk-infrastructure-deployment-controller-skill",
}
EXPECTED_SYSTEMS = {
    "Notion",
    "GitHub",
    "Vercel",
    "n8n",
    "Telegram",
    "Beast-Maus Bot API",
    "Stripe",
    "Buffer",
}


class BeastManagerDryRunTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.registry = json.loads(REGISTRY.read_text(encoding="utf-8"))
        cls.policy = json.loads(POLICY.read_text(encoding="utf-8"))

    def test_registry_contains_all_five_skills_and_linked_systems(self):
        skills = {item["skill"] for item in self.registry["roleSkills"]}
        systems = {item["system"] for item in self.registry["linkedSystems"]}
        self.assertEqual(skills, EXPECTED_SKILLS)
        self.assertTrue(EXPECTED_SYSTEMS.issubset(systems))
        self.assertEqual(len(self.registry["roleSkills"]), 5)

    def test_registry_is_non_secret(self):
        rendered = json.dumps(self.registry)
        for secret_name in self.registry["secrets"]["forbiddenInRepository"]:
            self.assertIn(secret_name, rendered)
            self.assertNotIn("Bearer ", rendered)
        for item in self.registry["linkedSystems"]:
            self.assertFalse(item["credentialValueInRepo"])

    def test_current_notion_architecture_prose_stays_draft(self):
        page = NotionPage(
            page_id="699a01c2-c2cf-83d1-b88f-0109170153d1",
            url="https://app.notion.com/p/699a01c2c2cf83d1b88f0109170153d1",
            title="Complete Dossier — Faculty Appointment & System Architecture",
            last_edited_at="2026-12-14T09:21:01Z",
            content="Prompt instructions are behavioral guidance, never a security boundary.",
        )
        result = import_notion_page(page)
        self.assertEqual(result.status, "DRAFT")
        self.assertFalse(result.activation_allowed)

    def test_explicit_repository_policy_can_only_be_validated(self):
        page = NotionPage(
            page_id="657a01c2-c2cf-83ff-8fdd-81768da6937e",
            url="https://app.notion.com/p/657a01c2c2cf83ff8fdd81768da6937e",
            title="CEO / Chief of Staff — Approval & Policy Gate Controller",
            last_edited_at="2026-12-14T09:21:01Z",
            content="<!-- beast-manager-policy:start -->\n"
            + json.dumps(self.policy)
            + "\n<!-- beast-manager-policy:end -->",
        )
        result = import_notion_page(page)
        self.assertEqual(result.status, "VALIDATED")
        self.assertFalse(result.activation_allowed)
        self.assertEqual(result.policy["policyId"], self.policy["policyId"])

    def test_unresolved_controls_keep_safe_defaults(self):
        controls = self.registry["activationGates"]["unresolvedConfiguration"]
        by_id = {item["id"]: item for item in controls}
        self.assertIn("opportunity-score-threshold", by_id)
        self.assertIn("platform-deployment-scope", by_id)
        self.assertIn("No automatic", by_id["opportunity-score-threshold"]["safeDefault"])
        self.assertIn("read-only", by_id["platform-deployment-scope"]["safeDefault"])


if __name__ == "__main__":
    unittest.main()
