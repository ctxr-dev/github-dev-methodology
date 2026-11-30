import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { check, name, recordBase } from "../tools/openspec/guards/fingerprint.mjs";
import {
  deltaText, mainSpecPath, put, specText, tempRoot,
} from "./chain-fixtures.mjs";

const ALPHA = "The system SHALL alpha.";
const BETA = "The system SHALL beta.";
const MAIN = specText("process/alpha", { Alpha: ALPHA, Beta: BETA });
const ALPHA_BLOCK = `### Requirement: Alpha\n${ALPHA}`;

const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const baseFile = (root, change) => join(root, "openspec", "changes", change, "base.json");
const readBase = (root, change) => JSON.parse(readFileSync(baseFile(root, change), "utf8"));
const renamed = (from, to) => `## RENAMED Requirements\n\n- FROM: \`### Requirement: ${from}\`\n- TO: \`### Requirement: ${to}\`\n`;

function sandbox({ main = MAIN } = {}) {
  const root = tempRoot("fingerprint");
  put(root, mainSpecPath("process/alpha"), main);
  return root;
}

function addDelta(root, change, text, capability = "process/alpha") {
  put(root, `openspec/changes/${change}/specs/${capability}/spec.md`, text);
}

function modifyAlpha(text = "The system SHALL alpha twice.") {
  return deltaText({ MODIFIED: { Alpha: text } });
}

test("the guard is named fingerprint", () => {
  assert.equal(name, "fingerprint");
});

test("a change that only adds passes and needs no base.json", async () => {
  const root = sandbox();
  addDelta(root, "adds", deltaText({ ADDED: { Gamma: "The system SHALL gamma." } }));
  assert.deepEqual(await check({ root }), []);
});

test("a tree with no active change and a tree with no openspec folder both pass", async () => {
  assert.deepEqual(await check({ root: sandbox() }), []);
  assert.deepEqual(await check({ root: join(sandbox(), "missing") }), []);
});

test("a MODIFIED target that is not in the main spec fails", async () => {
  const root = sandbox();
  addDelta(root, "amend", deltaText({ MODIFIED: { Gamma: "The system SHALL gamma." } }));
  const failures = await check({ root });
  assert.equal(failures.length, 1, failures.join("\n"));
  assert.match(failures[0], /openspec\/changes\/amend\/specs\/process\/alpha\/spec\.md:3: MODIFIED target "Gamma" is not in the current main spec/);
  assert.match(failures[0], /a change modifies only archived requirements/);
});

test("a MODIFIED delta for a capability that has no main spec fails", async () => {
  const root = sandbox();
  addDelta(root, "amend", modifyAlpha(), "process/new");
  assert.match((await check({ root }))[0], /MODIFIED target "Alpha" is not in the current main spec/);
});

test("a target with no base.json fails and says the fingerprint is missing", async () => {
  const root = sandbox();
  addDelta(root, "amend", modifyAlpha());
  const failures = await check({ root });
  assert.equal(failures.length, 1, failures.join("\n"));
  assert.match(failures[0], /MODIFIED target "Alpha" has no fingerprint in openspec\/changes\/amend\/base\.json/);
});

test("the fingerprint is the sha256 of the requirement block from its header to its last line", () => {
  const root = sandbox();
  addDelta(root, "amend", modifyAlpha());
  recordBase({ root, change: "amend" });
  assert.deepEqual(readBase(root, "amend"), { "process/alpha": { Alpha: sha256(ALPHA_BLOCK) } });
});

test("a target whose base was recorded from the current main spec passes", async () => {
  const root = sandbox();
  addDelta(root, "amend", modifyAlpha());
  recordBase({ root, change: "amend" });
  assert.deepEqual(await check({ root }), []);
});

test("the main block changing after the base was recorded fails: the 1387 overwrite", async () => {
  const root = sandbox();
  addDelta(root, "amend-two", modifyAlpha("The system SHALL alpha and log."));
  recordBase({ root, change: "amend-two" });
  put(root, mainSpecPath("process/alpha"), specText("process/alpha", { Alpha: "The system SHALL alpha twice.", Beta: BETA }));
  const failures = await check({ root });
  assert.equal(failures.length, 1, failures.join("\n"));
  assert.match(failures[0], /MODIFIED target "Alpha" changed in the main spec after base\.json recorded it/);
  assert.match(failures[0], /write the delta again from the current block and record the base again/);
});

test("another block of the same spec changing does not fail the target", async () => {
  const root = sandbox();
  addDelta(root, "amend", modifyAlpha());
  recordBase({ root, change: "amend" });
  put(root, mainSpecPath("process/alpha"), specText("process/alpha", { Alpha: ALPHA, Beta: "The system SHALL beta twice." }));
  assert.deepEqual(await check({ root }), []);
});

test("the fingerprint ignores line endings, a BOM and blank lines after the block", async () => {
  const root = sandbox();
  addDelta(root, "amend", modifyAlpha());
  recordBase({ root, change: "amend" });
  put(root, mainSpecPath("process/alpha"), `\uFEFF${MAIN.replaceAll("\n", "\r\n")}\r\n\r\n`);
  assert.deepEqual(await check({ root }), []);
});

test("a REMOVED target is fingerprinted and fails when its block changed", async () => {
  const root = sandbox();
  addDelta(root, "drop", deltaText({ REMOVED: { Alpha: "**Reason**: not needed" } }));
  recordBase({ root, change: "drop" });
  assert.deepEqual(await check({ root }), []);
  put(root, mainSpecPath("process/alpha"), specText("process/alpha", { Alpha: "The system SHALL alpha twice.", Beta: BETA }));
  assert.match((await check({ root }))[0], /REMOVED target "Alpha" changed in the main spec/);
});

test("a REMOVED target listed as a bullet is fingerprinted", async () => {
  const root = sandbox();
  addDelta(root, "drop", "## REMOVED Requirements\n\n- `### Requirement: Beta`\n");
  recordBase({ root, change: "drop" });
  assert.deepEqual(readBase(root, "drop"), { "process/alpha": { Beta: sha256(`### Requirement: Beta\n${BETA}`) } });
});

test("a RENAMED target is the FROM name and is fingerprinted", async () => {
  const root = sandbox();
  addDelta(root, "rename", renamed("Alpha", "Gamma"));
  recordBase({ root, change: "rename" });
  assert.deepEqual(Object.keys(readBase(root, "rename")["process/alpha"]), ["Alpha"]);
  assert.deepEqual(await check({ root }), []);
  put(root, mainSpecPath("process/alpha"), specText("process/alpha", { Alpha: "The system SHALL alpha twice.", Beta: BETA }));
  assert.match((await check({ root }))[0], /RENAMED target "Alpha" changed in the main spec/);
});

test("a RENAMED target that is not in the main spec fails", async () => {
  const root = sandbox();
  addDelta(root, "rename", renamed("Missing", "Gamma"));
  assert.match((await check({ root }))[0], /RENAMED target "Missing" is not in the current main spec/);
});

test("a MODIFIED name that a rename in the same delta introduces is not a target of its own", async () => {
  const root = sandbox();
  addDelta(root, "both", `${renamed("Alpha", "Gamma")}\n${deltaText({ MODIFIED: { Gamma: "The system SHALL gamma." } })}`);
  recordBase({ root, change: "both" });
  assert.deepEqual(Object.keys(readBase(root, "both")["process/alpha"]), ["Alpha"]);
  assert.deepEqual(await check({ root }), []);
});

test("targets in several capabilities are all checked and recorded under their capability", async () => {
  const root = sandbox();
  put(root, mainSpecPath("process/beta"), specText("process/beta", { Beta: BETA }));
  addDelta(root, "wide", modifyAlpha());
  addDelta(root, "wide", deltaText({ MODIFIED: { Beta: "The system SHALL beta twice." } }), "process/beta");
  recordBase({ root, change: "wide" });
  assert.deepEqual(Object.keys(readBase(root, "wide")), ["process/alpha", "process/beta"]);
  assert.deepEqual(await check({ root }), []);
});

test("every active change is checked and the change in the context selects one", async () => {
  const root = sandbox();
  addDelta(root, "one", modifyAlpha());
  addDelta(root, "two", modifyAlpha());
  recordBase({ root, change: "two" });
  assert.equal((await check({ root })).length, 1);
  assert.match((await check({ root }))[0], /openspec\/changes\/one\//);
  assert.deepEqual(await check({ root, change: "two" }), []);
  assert.equal((await check({ root, change: "one" })).length, 1);
});

test("a change that does not exist fails", async () => {
  assert.deepEqual(await check({ root: sandbox(), change: "nope" }), ["openspec/changes/nope does not exist"]);
});

test("a base.json that is not valid JSON fails and does not throw", async () => {
  const root = sandbox();
  addDelta(root, "amend", modifyAlpha());
  put(root, "openspec/changes/amend/base.json", "{nope");
  assert.deepEqual(await check({ root }), ["openspec/changes/amend/base.json: not valid JSON"]);
});

test("a base.json of the wrong shape fails", async () => {
  for (const wrong of ["[]", "{\"process/alpha\":[]}", "{\"process/alpha\":{\"Alpha\":\"short\"}}", "{\"process/alpha\":{\"Alpha\":5}}", "null"]) {
    const root = sandbox();
    addDelta(root, "amend", modifyAlpha());
    put(root, "openspec/changes/amend/base.json", wrong);
    assert.match((await check({ root }))[0], /openspec\/changes\/amend\/base\.json: must map each capability to/, wrong);
  }
});

test("a base.json with extra entries for requirements the delta does not name is accepted", async () => {
  const root = sandbox();
  addDelta(root, "amend", modifyAlpha());
  recordBase({ root, change: "amend" });
  const base = readBase(root, "amend");
  base["process/alpha"].Beta = sha256("anything");
  writeFileSync(baseFile(root, "amend"), JSON.stringify(base));
  assert.deepEqual(await check({ root }), []);
});

test("recordBase writes sorted keys, two-space indent and a trailing newline", () => {
  const root = sandbox();
  put(root, mainSpecPath("process/beta"), specText("process/beta", { Beta: BETA }));
  addDelta(root, "wide", deltaText({ MODIFIED: { Beta: "x", Alpha: "y" } }));
  addDelta(root, "wide", deltaText({ MODIFIED: { Beta: "z" } }), "process/beta");
  const { path } = recordBase({ root, change: "wide" });
  assert.equal(path, baseFile(root, "wide"));
  const text = readFileSync(path, "utf8");
  assert.ok(text.endsWith("}\n"));
  assert.deepEqual(Object.keys(JSON.parse(text)["process/alpha"]), ["Alpha", "Beta"]);
  assert.match(text, /^\{\n {2}"process\/alpha": \{\n {4}"Alpha": "[0-9a-f]{64}",\n/);
});

test("recordBase is idempotent", () => {
  const root = sandbox();
  addDelta(root, "amend", modifyAlpha());
  recordBase({ root, change: "amend" });
  const first = readFileSync(baseFile(root, "amend"), "utf8");
  recordBase({ root, change: "amend" });
  assert.equal(readFileSync(baseFile(root, "amend"), "utf8"), first);
});

test("recordBase records a target that is missing from the main spec as nothing, and the guard still fails", async () => {
  const root = sandbox();
  addDelta(root, "amend", deltaText({ MODIFIED: { Gamma: "x", Alpha: "y" } }));
  recordBase({ root, change: "amend" });
  assert.deepEqual(Object.keys(readBase(root, "amend")["process/alpha"]), ["Alpha"]);
  assert.match((await check({ root }))[0], /MODIFIED target "Gamma" is not in the current main spec/);
});

test("recordBase writes no file for a change without a target", () => {
  const root = sandbox();
  addDelta(root, "adds", deltaText({ ADDED: { Gamma: "The system SHALL gamma." } }));
  assert.deepEqual(recordBase({ root, change: "adds" }), { path: null, base: {} });
  assert.ok(!existsSync(baseFile(root, "adds")));
});

test("recordBase of a change that does not exist throws", () => {
  assert.throws(() => recordBase({ root: sandbox(), change: "nope" }), /openspec\/changes\/nope does not exist/);
});

test("recording again after the main block moved refreshes the fingerprint and the guard passes", async () => {
  const root = sandbox();
  addDelta(root, "amend", modifyAlpha());
  recordBase({ root, change: "amend" });
  put(root, mainSpecPath("process/alpha"), specText("process/alpha", { Alpha: "The system SHALL alpha twice.", Beta: BETA }));
  assert.equal((await check({ root })).length, 1);
  recordBase({ root, change: "amend" });
  assert.deepEqual(await check({ root }), []);
});
