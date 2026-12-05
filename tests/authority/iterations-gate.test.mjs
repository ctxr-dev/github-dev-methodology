import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPreview } from "../../plugins/calmer/skills/calmer/scripts/core/preview.mjs";
import { GATE_REASON } from "../../plugins/calmer/skills/calmer/scripts/core/authority/preview-gate.mjs";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-lock.mjs";
import { contextOf, decisionOf, findingsOf, withPermissions } from "./lib/decide-kit.mjs";
import { CLIENTS, SOLO, judge } from "./lib/hardening-kit.mjs";
import { PREVIEW_HOME, PREVIEW_REPO, PREVIEW_SESSION, T0, gateOf } from "./lib/preview-kit.mjs";

const PROJECT = "https://github.com/orgs/acme/projects/3";
const ADDED = [{ title: "Iteration 4", startDate: "2026-12-14", duration: 14 }, { title: "Iteration 5", startDate: "2026-12-28", duration: 14 }];
const identity = (text) => text;
const keep = (home) => home;
const fieldFlag = (field) => (field === "Iteration" ? "" : ` --field '${field}'`);
const applyCommand = (id, field = "Iteration") => `calmer iterations extend --count 2 --project ${PROJECT}${fieldFlag(field)} --apply ${id}`;

const extensionOf = (patch = {}) => buildPreview({
  kind: "iterations-extend",
  touches: [{ type: "remote", ref: `${PROJECT}#Iteration` }],
  extra: { project: PROJECT, field: "Iteration", fieldId: "PVTIF_1", count: 2, kept: 3, added: ADDED, ...patch },
  repo: PREVIEW_REPO, session: PREVIEW_SESSION, home: PREVIEW_HOME, now: T0, mask: identity, resolveHome: keep,
});

async function judgeRows(context = {}, stored = null) {
  const preview = stored ?? (await extensionOf());
  const found = await findingsOf(rows, applyCommand(preview.id), contextOf({ permissions: withPermissions("scoped"), previewGate: gateOf(preview), ...context }));
  return { found, preview };
}

test("the apply of an iterations preview asks on Claude and OMP and the question names the project, the field and every added iteration", async () => {
  const { found, preview } = await judgeRows();
  assert.equal(decisionOf(found), "ask");
  assert.equal(found[0].reason, `Add these iterations to the Iteration field of ${PROJECT}? Iteration 4 starts 2026-12-14 for 14 days; Iteration 5 starts 2026-12-28 for 14 days. The field keeps its 3 active iterations. Preview ${preview.id}, fingerprint ${preview.digest.slice(0, 8)}.`);
  assert.equal(decisionOf((await judgeRows({ client: "omp", cap: { hasUI: true } }, preview)).found), "ask");
  assert.equal(decisionOf((await judgeRows({ client: "omp", cap: { hasUI: false } }, preview)).found), "deny");
});

test("the apply on Codex is a deny that names the iterations command of this preview and what it would do", async () => {
  const { found, preview } = await judgeRows({ client: "codex" });
  assert.equal(decisionOf(found), "deny");
  assert.equal(found[0].rule, "apply-iterations-extend");
  assert.ok(found[0].reason.includes("Codex cannot show a question here"), found[0].reason);
  assert.ok(found[0].reason.includes("add iterations to a project needs your yes"), found[0].reason);
  assert.ok(found[0].reason.includes(`Run \`${applyCommand(preview.id)}\` yourself in a terminal`), found[0].reason);
});

test("the apply is a deny when the client runs without questions, and asks even when no lock is set", async () => {
  const { found, preview } = await judgeRows({ cap: { mode: "bypassPermissions" } });
  assert.equal(decisionOf(found), "deny");
  assert.equal(decisionOf((await judgeRows({ setUp: false, permissions: {} }, preview)).found), "ask");
});

test("decide on the apply call of an iterations preview asks on Claude and OMP, denies on Codex and names the iterations rule", async () => {
  const preview = await extensionOf();
  for (const client of CLIENTS) {
    const result = await judge(applyCommand(preview.id), { ...SOLO, client, previewGate: gateOf(preview) });
    assert.equal(result.decision, client.client === "codex" ? "deny" : "ask", client.name);
    assert.equal(result.rule, "apply-iterations-extend", client.name);
  }
});

test("a preview for a field other than the default names that field in the question and in the command", async () => {
  const preview = await extensionOf({ field: "Sprint" });
  const gate = await gateOf(preview)(preview.id);
  assert.equal(gate.decision, "ask");
  assert.equal(gate.command, applyCommand(preview.id, "Sprint"));
  assert.ok(gate.reason.includes(`the Sprint field of ${PROJECT}?`), gate.reason);
});

test("an iterations preview that is too long for one question is a deny that names the iterations command of this preview", async () => {
  const preview = await extensionOf();
  const gate = await gateOf(preview, {}, { textMax: 60 })(preview.id);
  assert.equal(gate.decision, "deny");
  assert.equal(gate.rule, "preview-too-long");
  assert.ok(gate.reason.includes(`\`${applyCommand(preview.id)}\``), gate.reason);
});

test("a stored iterations preview without a valid project, field, count, kept number or list of iterations is refused and shows no question", async () => {
  const stored = [
    { project: "" }, { project: 3 }, { project: "http://github.com/orgs/acme/projects/3" }, { project: `${PROJECT}; rm -rf ~` }, { project: "https://github.com/acme/projects/3" },
    { field: "" }, { field: 3 }, { field: "A'; rm -rf ~; '" }, { field: "x".repeat(51) }, { count: 0 }, { count: "2" }, { count: 3 }, { kept: -1 }, { kept: "3" },
    { added: [] }, { added: "x" }, { added: [{ title: "A" }] }, { added: [{ title: 3, startDate: "2026-12-14", duration: 14 }, ADDED[1]] },
    { added: [{ title: "A", startDate: "2026-12-14", duration: 0 }, ADDED[1]] }, { added: [{ title: "A", startDate: "", duration: 14 }, ADDED[1]] },
  ];
  for (const patch of stored) {
    const preview = await extensionOf(patch);
    const gate = await gateOf(preview)(preview.id);
    assert.equal(gate.decision, "deny", JSON.stringify(patch));
    assert.equal(gate.reason, GATE_REASON, JSON.stringify(patch));
    assert.equal(gate.cause, "unshown", JSON.stringify(patch));
  }
});

test("a stored iterations preview whose project, field, count or iterations were edited after it was written is refused", async () => {
  const preview = await extensionOf();
  for (const patch of [{ project: "https://github.com/orgs/acme/projects/9" }, { field: "Sprint" }, { added: [ADDED[0], { ...ADDED[1], startDate: "2027-01-04" }] }, { kept: 9 }]) {
    const edited = { ...structuredClone(preview), ...patch };
    const gate = await gateOf(edited)(edited.id);
    assert.equal(gate.decision, "deny", JSON.stringify(patch));
    assert.equal(gate.cause, "digest", JSON.stringify(patch));
  }
});

test("an iteration title that the masker changes is refused and no question is shown", async () => {
  const preview = await extensionOf({ added: [{ ...ADDED[0], title: "Iteration 4 abc1234" }, ADDED[1]] });
  const gate = await gateOf(preview, { mask: (text) => text.replaceAll("abc1234", "****") })(preview.id);
  assert.equal(gate.decision, "deny");
  assert.equal(gate.cause, "masker");
});

test("the plain iterations call that only writes a preview is not judged by an apply row", async () => {
  const found = await findingsOf(rows, `calmer iterations extend --count 2 --project ${PROJECT}`, contextOf({ permissions: withPermissions("scoped") }));
  assert.equal(decisionOf(found), "allow");
});
