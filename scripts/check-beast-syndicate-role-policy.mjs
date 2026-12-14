import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const policy = JSON.parse(await readFile(new URL("../config/beast-syndicate-role-policy.json", import.meta.url), "utf8"));
const roles = policy.roles;
const allSelectors = new Set();
for (const [roleName, role] of Object.entries(roles)) {
  assert.equal(typeof role.description, "string", `${roleName} needs a description`);
  assert.ok(Array.isArray(role.allow), `${roleName}.allow must be an array`);
  assert.ok(Array.isArray(role.deny), `${roleName}.deny must be an array`);
  assert.ok(Array.isArray(role.approvalRequired), `${roleName}.approvalRequired must be an array`);
  for (const selector of [...role.allow, ...role.deny, ...role.approvalRequired]) {
    assert.match(selector, /^(?:\*|mcp:[^:]+:[^:*]+|mcp:[^:]+:\*)$/, `${roleName}: invalid selector ${selector}`);
    allSelectors.add(selector);
  }
  const overlap = role.allow.filter((selector) => role.deny.includes(selector));
  assert.deepEqual(overlap, [], `${roleName}: allow/deny overlap: ${overlap.join(", ")}`);
}

assert.equal(policy.mode, "deny-by-default");
assert.equal(policy.enforcement.promptIsNotAuthorization, true);
assert.equal(policy.enforcement.failClosedOnUnknownSelector, true);
assert.equal(policy.enforcement.failClosedOnUnknownRole, true);
assert.equal(policy.enforcement.globalPauseKillSwitch, true);
assert.ok(policy.dataBoundaries.secretValues.includes("never_return_or_log"));

const deny = (role, prefix) => roles[role].deny.filter((selector) => selector === `${prefix}:*` || selector.startsWith(`${prefix}:`));
const allowsAny = (role, prefix) => roles[role].allow.some((selector) => selector === `${prefix}:*` || selector.startsWith(`${prefix}:`));

assert.equal(allowsAny("opportunity_desk", "mcp:stripe"), false);
assert.equal(allowsAny("opportunity_desk", "mcp:wallet"), false);
assert.ok(deny("opportunity_desk", "mcp:buffer").length > 0);
assert.equal(allowsAny("finance", "mcp:wallet"), false);
assert.ok(deny("finance", "mcp:github").length > 0);
assert.ok(deny("finance", "mcp:vercel").length > 0);
assert.ok(deny("finance", "mcp:n8n").length > 0);
assert.equal(allowsAny("platform", "mcp:stripe"), false);
assert.equal(allowsAny("platform", "mcp:wallet"), false);
assert.ok(deny("platform", "mcp:stripe").length > 0);
assert.ok(deny("platform", "mcp:wallet").length > 0);
assert.equal(roles.delivery_growth.allow.includes("mcp:buffer:post_draft"), true);
assert.ok(roles.delivery_growth.approvalRequired.includes("mcp:buffer:create_post"));
assert.equal(roles.delivery_growth.allow.includes("mcp:buffer:create_post"), false);
assert.equal(roles.finance.allow.some((selector) => selector.includes("create_refund")), false);
assert.ok(roles.finance.approvalRequired.includes("mcp:stripe:create_refund"));
assert.ok(roles.finance.approvalRequired.includes("mcp:stripe:create_payout"));
assert.ok(roles.finance.approvalRequired.includes("mcp:stripe:create_payment_link"));
assert.equal(roles.owner_ceo.allow.some((selector) => selector.startsWith("mcp:wallet:")), false);

console.log(`Beast Syndicate role policy OK: ${Object.keys(roles).length} roles, ${allSelectors.size} unique selectors`);
