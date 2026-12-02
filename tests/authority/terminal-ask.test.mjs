import assert from "node:assert/strict";
import { test } from "node:test";
import { createDecider } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide-engine.mjs";
import { decideLock } from "../../plugins/calmer/skills/calmer/scripts/core/authority/lock-matrix.mjs";
import * as lock from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-lock.mjs";
import { PERMISSIONS, contextOf, findingsOf } from "./lib/decide-kit.mjs";

const decide = createDecider([lock]);
const CANNOT_ASK = [["codex", "codex", {}], ["claude in bypassPermissions", "claude", { mode: "bypassPermissions" }], ["claude in acceptEdits", "claude", { mode: "acceptEdits" }], ["omp without a UI", "omp", { hasUI: false }]];
const CAN_ASK = [["claude in default mode", "claude", { mode: "default" }], ["claude with no mode", "claude", {}], ["omp with a UI", "omp", { hasUI: true }]];
const gitFacts = () => ({ branch: "feat/x", detached: false, defaultBranch: "main", leased: true });
const permissions = (push, merge = "ask") => ({ ...PERMISSIONS, push, merge });
const pushOf = (extra) => contextOf({ gitFacts, ...extra });
const stub = (id, result) => ({ rows: [{ id, match: result }] });
const always = (decision, rule, extra = {}) => stub(rule, () => ({ decision, rule, reason: `${rule}: ${decision}`, ...extra }));
const marked = (value, key) => key in value;

test("the matrix marks the deny of an ask that the client cannot show, and no other answer", () => {
  for (const [name, client, cap] of CANNOT_ASK) {
    const result = decideLock({ action: "push", authority: "ask", client, cap });
    assert.equal(result.decision, "deny", name);
    assert.equal(result.mapped, true, name);
  }
  for (const [name, client, cap] of CAN_ASK) {
    const result = decideLock({ action: "push", authority: "ask", client, cap });
    assert.equal(result.decision, "ask", name);
    assert.equal(marked(result, "mapped"), false, name);
  }
  for (const [name, client, cap] of [...CANNOT_ASK, ...CAN_ASK]) {
    const result = decideLock({ action: "push", authority: "never", client, cap });
    assert.equal(result.decision, "deny", name);
    assert.equal(marked(result, "mapped"), false, name);
  }
});

test("a lock finding says it came from an ask only when the client could not show that ask", async () => {
  for (const [name, client, cap] of CANNOT_ASK) {
    const [asked] = await findingsOf(lock.rows, "git push origin feature", pushOf({ client, cap }));
    assert.equal(asked.decision, "deny", name);
    assert.equal(asked.fromAsk, true, name);
    const [never] = await findingsOf(lock.rows, "git push origin feature", pushOf({ client, cap, permissions: permissions("never") }));
    assert.equal(never.decision, "deny", name);
    assert.equal(never.mapped, true, name);
    assert.equal(marked(never, "fromAsk"), false, name);
  }
  for (const [name, client, cap] of CAN_ASK) {
    const [shown] = await findingsOf(lock.rows, "git push origin feature", pushOf({ client, cap }));
    assert.equal(shown.decision, "ask", name);
    assert.equal(marked(shown, "fromAsk"), false, name);
  }
});

test("a verdict that denies only because the client cannot show its ask says so, on every such client", async () => {
  for (const [name, client, cap] of CANNOT_ASK) {
    const verdict = await decide("git push origin feature", pushOf({ client, cap }));
    assert.equal(verdict.decision, "deny", name);
    assert.equal(verdict.rule, "lock-push", name);
    assert.equal(verdict.asked, true, name);
    const toDefault = await decide("git push origin main", pushOf({ client, cap }));
    assert.equal(toDefault.decision, "deny", name);
    assert.equal(toDefault.asked, true, name);
  }
});

test("a verdict that asks, or that allows, carries no mark", async () => {
  for (const [name, client, cap] of CAN_ASK) {
    const verdict = await decide("git push origin feature", pushOf({ client, cap }));
    assert.equal(verdict.decision, "ask", name);
    assert.equal(marked(verdict, "asked"), false, name);
  }
  const allowed = await decide("git status", pushOf({ client: "codex" }));
  assert.deepEqual(allowed, { decision: "allow", reason: "", rule: null, findings: [] });
});

test("a verdict with a deny that is not an ask never says it was asked, whatever the order of the findings", async () => {
  for (const [push, merge] of [["ask", "never"], ["never", "ask"], ["never", "never"]]) {
    const verdict = await decide("git push origin main", pushOf({ client: "codex", permissions: permissions(push, merge) }));
    assert.equal(verdict.decision, "deny", `${push}/${merge}`);
    assert.equal(marked(verdict, "asked"), false, `${push}/${merge}`);
  }
  const never = await decide("git push origin feature", pushOf({ client: "codex", permissions: permissions("never") }));
  assert.equal(never.rule, "lock-push");
  assert.equal(marked(never, "asked"), false);
});

test("a deny of a word that the shell builds is a real deny, though it carries the mapped marker", async () => {
  const verdict = await decide("git push -$@f origin feature", pushOf({ client: "codex" }));
  assert.equal(verdict.decision, "deny");
  assert.equal(verdict.rule, "unreadable-word");
  assert.equal(marked(verdict, "asked"), false);
});

test("an ask of any row that the engine turns into a deny says so, and a row deny beside it takes the mark away", async () => {
  const ask = always("ask", "fixed-row", { action: "change a policy file" });
  const beside = always("deny", "own-deny", { mapped: true });
  for (const [name, client, cap] of CANNOT_ASK) {
    const verdict = await createDecider([ask])("ls", contextOf({ client, cap }));
    assert.equal(verdict.decision, "deny", name);
    assert.equal(verdict.asked, true, name);
    const mixed = await createDecider([ask, beside])("ls", contextOf({ client, cap }));
    assert.equal(mixed.decision, "deny", name);
    assert.equal(marked(mixed, "asked"), false, name);
  }
  for (const [name, client, cap] of CAN_ASK) assert.equal(marked(await createDecider([ask])("ls", contextOf({ client, cap })), "asked"), false, name);
});

test("a row that throws is a deny that was never an ask", async () => {
  const broken = stub("broken", () => { throw new Error("boom"); });
  const verdict = await createDecider([broken, always("ask", "fixed-row", { action: "change a policy file" })])("ls", contextOf({ client: "codex" }));
  assert.equal(verdict.rule, "decide-error");
  assert.equal(marked(verdict, "asked"), false);
});
