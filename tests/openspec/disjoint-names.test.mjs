import assert from "node:assert/strict";
import { test } from "node:test";
import { check } from "../tools/openspec/guards/disjoint.mjs";
import {
  archivedDeltaPath, deltaPath, deltaText, mainSpecPath, mainSpecText, PURPOSE, requirementText,
} from "./spec-fixtures.mjs";
import { makeTree, ownershipFiles } from "./tree-fixtures.mjs";

const OWNERS = ownershipFiles({
  "owner-a": { capabilities: ["area/one"] },
  "owner-b": { capabilities: ["area/two"] },
  "amend-area-one-1": { wave: 6 },
  "amend-area-one-2": { wave: 6 },
});

const rule = (name) => requirementText(name);
const added = (...names) => deltaText({ purpose: PURPOSE, added: names.map(rule) });
const modified = (...names) => deltaText({ modified: names.map(rule) });
const mainSpec = (capability, ...names) => ({ [mainSpecPath(capability)]: mainSpecText(names.map(rule)) });
const findingsFor = (t, files) => check({ root: makeTree(t, { ...OWNERS, ...files }) });
const text = (findings) => findings.join("\n");

test("an owner that adds to its own capability passes", async (t) => {
  assert.deepEqual(await findingsFor(t, { [deltaPath("owner-a", "area/one")]: added("Rule A") }), []);
});

test("a change with a delta for a capability that another change owns fails", async (t) => {
  const findings = await findingsFor(t, { [deltaPath("owner-a", "area/two")]: added("Rule A") });
  assert.deepEqual(findings, ["change owner-a has a delta for capability area/two, which owner-b owns"]);
});

test("a change that only modifies a capability it does not own fails unless it is an amend change", async (t) => {
  const files = { ...mainSpec("area/two", "Existing"), [deltaPath("owner-a", "area/two")]: modified("Existing") };
  assert.match(text(await findingsFor(t, files)), /change owner-a has a delta for capability area\/two, which owner-b owns/);
});

test("a capability that nobody owns fails wherever it shows up", async (t) => {
  const findings = await findingsFor(t, {
    [deltaPath("owner-a", "area/three")]: added("Rule A"),
    ...mainSpec("area/four", "Rule B"),
    [archivedDeltaPath("owner-a", "area/five")]: added("Rule C"),
  });
  const text3 = text(findings);
  assert.match(text3, /capability area\/three has no owner/);
  assert.match(text3, /capability area\/four has no owner/);
  assert.match(text3, /capability area\/five has no owner/);
  assert.equal(findings.length, 3);
});

test("a capability that two ownership files list fails and names both", async (t) => {
  const files = { ...ownershipFiles({ "owner-c": { capabilities: ["area/one"] } }) };
  const findings = await findingsFor(t, files);
  assert.deepEqual(findings, ["capability area/one is owned by both owner-a and owner-c"]);
});

test("a change without an ownership file fails, active or archived", async (t) => {
  const findings = await findingsFor(t, {
    [deltaPath("orphan", "area/one")]: added("Rule A"),
    [archivedDeltaPath("old-orphan", "area/one")]: added("Rule B"),
  });
  assert.match(text(findings), /change orphan has no openspec\/ownership\/orphan\.json/);
  assert.match(text(findings), /change old-orphan has no openspec\/ownership\/old-orphan\.json/);
});

test("an amend change that only modifies requirements of a capability it does not own passes", async (t) => {
  const files = { ...mainSpec("area/one", "Existing"), [deltaPath("amend-area-one-1", "area/one")]: modified("Existing") };
  assert.deepEqual(await findingsFor(t, files), []);
});

test("an amend change with an ADDED, REMOVED or RENAMED section fails", async (t) => {
  const sections = {
    ADDED: added("Fresh"),
    REMOVED: deltaText({ removed: ["Existing"] }),
    RENAMED: "## RENAMED Requirements\n\n- FROM: `### Requirement: Existing`\n- TO: `### Requirement: Renamed`\n",
  };
  for (const [kind, delta] of Object.entries(sections)) {
    const files = { ...mainSpec("area/one", "Existing"), [deltaPath("amend-area-one-1", "area/one")]: delta };
    assert.match(text(await findingsFor(t, files)), new RegExp(`amend change amend-area-one-1 must be MODIFIED-only, but has ## ${kind} Requirements`), kind);
  }
});

const addedAndModified = (addedNames, modifiedNames) => deltaText({ added: addedNames.map(rule), modified: modifiedNames.map(rule) });

test("an amend change that adds to a capability where it also modifies a requirement passes", async (t) => {
  const files = { ...mainSpec("area/one", "Existing"), [deltaPath("amend-area-one-1", "area/one")]: addedAndModified(["Fresh", "Other"], ["Existing"]) };
  assert.deepEqual(await findingsFor(t, files), []);
});

test("an amend change that adds to a capability where it modifies nothing fails even when it modifies another", async (t) => {
  const files = {
    ...mainSpec("area/one", "Existing"),
    [deltaPath("amend-area-one-1", "area/one")]: modified("Existing"),
    [deltaPath("amend-area-one-1", "area/two")]: added("Fresh"),
  };
  const findings = await findingsFor(t, files);
  assert.equal(findings.length, 1);
  assert.match(findings[0], /^openspec\/changes\/amend-area-one-1\/specs\/area\/two\/spec\.md:\d+: amend change amend-area-one-1 must be MODIFIED-only, but has ## ADDED Requirements$/);
});

test("an amend change whose MODIFIED section holds no requirement still cannot add", async (t) => {
  const files = { ...mainSpec("area/one", "Existing"), [deltaPath("amend-area-one-1", "area/one")]: `${added("Fresh")}\n## MODIFIED Requirements\n\n` };
  assert.match(text(await findingsFor(t, files)), /amend change amend-area-one-1 must be MODIFIED-only, but has ## ADDED Requirements/);
});

test("an amend change that modifies and adds still fails on a REMOVED or RENAMED section", async (t) => {
  const sections = {
    REMOVED: deltaText({ removed: ["Gone"] }),
    RENAMED: "## RENAMED Requirements\n\n- FROM: `### Requirement: Gone`\n- TO: `### Requirement: Renamed`\n",
  };
  for (const [kind, extra] of Object.entries(sections)) {
    const files = { ...mainSpec("area/one", "Existing", "Gone"), [deltaPath("amend-area-one-1", "area/one")]: `${addedAndModified(["Fresh"], ["Existing"])}\n${extra}` };
    const findings = await findingsFor(t, files);
    assert.match(text(findings), new RegExp(`amend change amend-area-one-1 must be MODIFIED-only, but has ## ${kind} Requirements`), kind);
    assert.doesNotMatch(text(findings), /has ## ADDED/, kind);
  }
});

test("the same name added in two active changes fails and names both places", async (t) => {
  const findings = await findingsFor(t, {
    [deltaPath("owner-a", "area/one")]: added("Shared"),
    [deltaPath("owner-b", "area/two")]: added("Shared"),
  });
  assert.equal(findings.length, 1);
  assert.match(findings[0], /^requirement "Shared" is named twice in the active changes: openspec\/changes\/owner-a\/specs\/area\/one\/spec\.md:\d+, openspec\/changes\/owner-b\/specs\/area\/two\/spec\.md:\d+$/);
});

test("a name that occurs twice in one delta fails", async (t) => {
  const findings = await findingsFor(t, { [deltaPath("owner-a", "area/one")]: added("Twice", "Twice") });
  assert.match(text(findings), /requirement "Twice" is named twice in the active changes/);
});

test("a name added by an active change that a main spec already defines fails", async (t) => {
  const inOtherCapability = { ...mainSpec("area/two", "Taken"), [deltaPath("owner-a", "area/one")]: added("Taken") };
  assert.match(text(await findingsFor(t, inOtherCapability)), /requirement "Taken" is added at openspec\/changes\/owner-a\/specs\/area\/one\/spec\.md:\d+, where it is already defined at openspec\/specs\/area\/two\/spec\.md:\d+/);
  const inSameCapability = { ...mainSpec("area/one", "Taken"), [deltaPath("owner-a", "area/one")]: added("Taken") };
  assert.match(text(await findingsFor(t, inSameCapability)), /requirement "Taken" is added at/);
});

test("two main specs that define the same name fail", async (t) => {
  const findings = await findingsFor(t, { ...mainSpec("area/one", "Same"), ...mainSpec("area/two", "Same") });
  assert.equal(findings.length, 1);
  assert.match(findings[0], /^requirement "Same" is defined twice: openspec\/specs\/area\/one\/spec\.md:\d+ and openspec\/specs\/area\/two\/spec\.md:\d+$/);
});

test("an archived ADDED name that is also in the main spec of its capability passes", async (t) => {
  const files = { ...mainSpec("area/one", "Settled"), [archivedDeltaPath("owner-a", "area/one")]: added("Settled") };
  assert.deepEqual(await findingsFor(t, files), []);
});

test("an archived name that has left the main spec cannot be added again", async (t) => {
  const files = {
    [archivedDeltaPath("owner-a", "area/one")]: added("Gone"),
    [deltaPath("owner-a", "area/one")]: added("Gone"),
  };
  assert.match(text(await findingsFor(t, files)), /requirement "Gone" is added at .*, where it is already defined at openspec\/changes\/archive\/2026-11-30-owner-a\//);
});

test("two archived changes that add the same name fail even when the main spec holds it once", async (t) => {
  const files = {
    ...mainSpec("area/one", "Dup"),
    "openspec/changes/archive/2026-11-29-owner-a/specs/area/one/spec.md": added("Dup"),
    "openspec/changes/archive/2026-11-30-owner-a/specs/area/one/spec.md": added("Dup"),
  };
  assert.match(text(await findingsFor(t, files)), /requirement "Dup" is defined twice/);
});

test("two active amend changes that modify the same requirement fail", async (t) => {
  const files = {
    ...mainSpec("area/one", "Existing"),
    [deltaPath("amend-area-one-1", "area/one")]: modified("Existing"),
    [deltaPath("amend-area-one-2", "area/one")]: modified("Existing"),
  };
  const findings = await findingsFor(t, files);
  assert.equal(findings.length, 1);
  assert.match(findings[0], /requirement "Existing" is named twice in the active changes: .*amend-area-one-1.*, .*amend-area-one-2/);
});

test("amend changes that modify different requirements of one capability pass", async (t) => {
  const files = {
    ...mainSpec("area/one", "First", "Second"),
    [deltaPath("amend-area-one-1", "area/one")]: modified("First"),
    [deltaPath("amend-area-one-2", "area/one")]: modified("Second"),
  };
  assert.deepEqual(await findingsFor(t, files), []);
});

test("a REMOVED or RENAMED FROM name counts among the active changes", async (t) => {
  const files = {
    ...mainSpec("area/one", "Existing"),
    [deltaPath("owner-a", "area/one")]: deltaText({ removed: ["Existing"] }),
    [deltaPath("amend-area-one-1", "area/one")]: modified("Existing"),
  };
  assert.match(text(await findingsFor(t, files)), /requirement "Existing" is named twice in the active changes/);
});

test("a RENAMED TO name that is already defined fails", async (t) => {
  const renamed = "## RENAMED Requirements\n\n- FROM: `### Requirement: Existing`\n- TO: `### Requirement: Taken`\n";
  const files = { ...mainSpec("area/one", "Existing"), ...mainSpec("area/two", "Taken"), [deltaPath("owner-a", "area/one")]: renamed };
  assert.match(text(await findingsFor(t, files)), /requirement "Taken" is added at .*, where it is already defined at openspec\/specs\/area\/two\/spec\.md/);
});

test("a name modified by one change and defined by the main spec is no duplicate", async (t) => {
  const files = { ...mainSpec("area/one", "Existing"), [deltaPath("owner-a", "area/one")]: modified("Existing") };
  assert.deepEqual(await findingsFor(t, files), []);
});
