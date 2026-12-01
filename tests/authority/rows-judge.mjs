import assert from "node:assert/strict";
import { REASON_MAX, askReason } from "../../plugins/calmer/skills/calmer/scripts/core/authority/reasons.mjs";
import { ASK_ACTIONS } from "../../plugins/calmer/skills/calmer/scripts/core/authority/sentences.mjs";
import { unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";

const PORTS = { readGitAliases: () => "", readGhAliases: () => "", readScript: () => ({ kind: "unreadable" }), cwd: "/work/repo" };

export function judge(rows, text, context = {}, ports = {}) {
  const { units } = unwrap(text, { ...PORTS, ...ports });
  const full = { cwd: "/work/repo", units, ...context };
  return units.flatMap((unit) => rows.flatMap((row) => [row.match(unit, full)].filter((hit) => hit !== null)));
}

export const rulesOf = (rows, text, context) => judge(rows, text, context).map((hit) => hit.rule);
export const hitBy = (rows, rule, text, context) => judge(rows, text, context).find((hit) => hit.rule === rule) ?? null;

export function assertShape(hit) {
  assert.ok(["deny", "ask"].includes(hit.decision), `${hit.rule} decision is ${hit.decision}`);
  assert.equal(typeof hit.reason, "string", hit.rule);
  if (hit.decision === "deny") assert.equal(hit.mapped, true, `${hit.rule} deny is not marked mapped`);
  else assert.equal(hit.action, ASK_ACTIONS[hit.rule], `${hit.rule} ask has not its action label`);
}

export function assertHits(rows, rule, decision, texts, context) {
  for (const text of texts) {
    const hit = hitBy(rows, rule, text, context);
    assert.ok(hit !== null, `${rule} should match: ${text}`);
    assert.equal(hit.decision, decision, `${rule} decision for: ${text}`);
    assertShape(hit);
  }
}

export function assertMisses(rows, rule, texts, context) {
  for (const text of texts) assert.equal(hitBy(rows, rule, text, context), null, `${rule} should not match: ${text}`);
}

export function assertFrame(hit, endsWith, markers = []) {
  assertShape(hit);
  assert.equal(hit.decision, "deny");
  assert.ok(hit.reason.startsWith(`${hit.rule}: `), hit.reason);
  assert.ok(hit.reason.endsWith(endsWith), hit.reason);
  assert.ok(hit.reason.length <= REASON_MAX, `${hit.rule} reason is ${hit.reason.length} characters`);
  for (const marker of markers) assert.ok(!hit.reason.includes(marker), `${hit.rule} reason echoes ${marker}`);
}

export function assertAskFrame(hit, markers = []) {
  assertShape(hit);
  assert.equal(hit.decision, "ask");
  assert.equal(hit.reason, askReason(hit.rule));
  assert.ok(hit.reason.length <= REASON_MAX, `${hit.rule} reason is ${hit.reason.length} characters`);
  for (const marker of markers) assert.ok(!hit.reason.includes(marker) && !hit.action.includes(marker), `${hit.rule} reason echoes ${marker}`);
}
