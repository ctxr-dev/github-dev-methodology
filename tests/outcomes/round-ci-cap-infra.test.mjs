import assert from "node:assert/strict";
import { test } from "node:test";
import { attention } from "../../plugins/calmer/skills/calmer/scripts/core/attention.mjs";
import { buildSnapshot } from "../../plugins/calmer/skills/calmer/scripts/providers/github/snapshot.mjs";
import { HEAD, contextOf, rawOf, run } from "../reviewers/lib/raw.mjs";

const POLICY = Object.freeze({ timeout_min: 15, round_cap: { ci: 2, review: 3 } });
const NOW = Date.parse("2026-12-01T09:40:00.000Z");
const OLDER_RED_HEADS = Object.freeze(["1".repeat(40), "2".repeat(40)]);
const attempt = (number) => ({ checkSuite: { workflowRun: { runAttempt: number } } });
const INFRA = Object.freeze(["timed_out", "cancelled"]);
const classed = (check) => ({ ...check, failureClass: INFRA.includes(check.result) ? "infra" : check.result === "failure" ? "test" : null });

function decide(nodes) {
  const rollup = { state: "FAILURE", contexts: { pageInfo: { hasNextPage: false }, nodes } };
  const raw = rawOf({ head: { nodes: [{ commit: { oid: HEAD, statusCheckRollup: rollup } }] } });
  const snapshot = buildSnapshot(raw, contextOf({ seen: new Map() }));
  const history = { ciRedHeads: OLDER_RED_HEADS, reviewRedHeads: [] };
  return attention({ snapshot: { ...snapshot, checks: snapshot.checks.map(classed), history }, reviewers: {}, policy: POLICY, authority: "ask", now: NOW });
}

test("a timed out run on its first attempt at the CI cap gets its one free rerun before the handoff", () => {
  const result = decide([run("test", { conclusion: "TIMED_OUT", ...attempt(1) })]);
  assert.notEqual(result.reason, "round_cap_ci");
  assert.equal(result.reason, "ci_red");
});

test("a cancelled run on its first attempt at the CI cap gets the free rerun too", () => {
  assert.notEqual(decide([run("test", { conclusion: "CANCELLED", ...attempt(1) })]).reason, "round_cap_ci");
});

test("a timed out run on its second attempt at the CI cap is the handoff, the free rerun is spent", () => {
  assert.equal(decide([run("test", { conclusion: "TIMED_OUT", ...attempt(2) })]).reason, "round_cap_ci");
});

test("a failed run at the CI cap is the handoff, a real failure gets no free rerun", () => {
  assert.equal(decide([run("test", { conclusion: "FAILURE", ...attempt(1) })]).reason, "round_cap_ci");
});

test("an infrastructure flake next to a real failure at the CI cap is the handoff", () => {
  const nodes = [run("slow", { conclusion: "TIMED_OUT", ...attempt(1) }), run("unit", { conclusion: "FAILURE", ...attempt(1) })];
  assert.equal(decide(nodes).reason, "round_cap_ci");
});
