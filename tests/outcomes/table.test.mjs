import assert from "node:assert/strict";
import { test } from "node:test";
import { SIGNAL_TABLE, STATES, mapSignal, reviewDefaults, severityOf, effectiveSeverity } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes.mjs";
import { REPO_ROOT, readJson } from "./lib/world.mjs";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const cases = readJson("tests/fixtures/outcomes/table-cases.json");
const matches = (entry, facts) => Object.entries(entry.match).every(([key, allowed]) => allowed.includes(facts[key]));

for (const entry of cases) {
  test("table: " + entry.signal + " " + JSON.stringify(entry.facts), () => {
    assert.deepEqual(mapSignal(entry.signal, entry.facts), { state: entry.state, reason: entry.reason });
  });
}

test("every row of the table has a hand-written case that reaches it", () => {
  const reached = new Set(cases.map((entry) => SIGNAL_TABLE.find((row) => row.signal === entry.signal && matches(row, entry.facts))));
  const unreached = SIGNAL_TABLE.filter((row) => !reached.has(row)).map((row) => row.signal + " " + JSON.stringify(row.match));
  assert.deepEqual(unreached, []);
});

test("every state of a row is one of the seven", () => {
  assert.equal(STATES.length, 7);
  for (const row of SIGNAL_TABLE) assert.ok(row.state === null || STATES.includes(row.state), row.signal);
});

test("no host word reaches the table", () => {
  const source = readFileSync(join(REPO_ROOT, "plugins/calmer/skills/calmer/scripts/core/outcomes/table.mjs"), "utf8");
  assert.deepEqual(source.match(/\b(?:APPROVED|CHANGES_REQUESTED|COMMENTED|DISMISSED|SUCCESS|FAILURE|NEUTRAL|CANCELLED|SKIPPED|TIMED_OUT|ACTION_REQUIRED|STARTUP_FAILURE|BLOCKED|DIRTY|BEHIND|CLEAN|UNSTABLE|HAS_HOOKS|UNKNOWN|OWNER|MEMBER|COLLABORATOR|IN_PROGRESS|COMPLETED)\b|(?<![A-Za-z_])(?:action_required|startup_failure)|mergeStateStatus|reviewDecision|authorAssociation|nameWithOwner|\bgh\b/g) ?? [], []);
});

test("an unmatched signal maps to nothing", () => {
  assert.equal(mapSignal("check.exploded", {}), null);
  assert.equal(mapSignal("request.waiting", { kind: "bot" }), null);
});

test("the defaults come from the review registry file", () => {
  const defaults = reviewDefaults();
  assert.deepEqual(defaults.mode, { human: "blocking", team: "blocking", bot: "advisory" });
  assert.deepEqual(defaults.timeout_min, { bot: 15, check: 15 });
  assert.deepEqual(defaults.round_cap, { ci: 2, review: 3 });
  assert.equal("human" in defaults.timeout_min, false);
});

test("an unknown severity label is top, a known lower label is lower", () => {
  assert.equal(severityOf("surprise"), "top");
  assert.equal(severityOf("__proto__"), "top");
  assert.equal(severityOf("constructor"), "top");
  assert.equal(severityOf(undefined), "top");
  assert.equal(severityOf("Nitpick"), "lower");
  assert.equal(severityOf(" minor "), "lower");
  assert.equal(severityOf("minor", { minor: "top" }), "top");
});

test("a lower label that another actor edited counts as top, and so does an unreadable editor", () => {
  assert.equal(effectiveSeverity({ label: "nit", editedByOther: true }), "top");
  assert.equal(effectiveSeverity({ label: "nit", editorReadable: false }), "top");
  assert.equal(effectiveSeverity({ label: "nit" }), "lower");
});
