import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { driftCheck } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/selfheal-drift.mjs";
import { capAuthority } from "../../plugins/calmer/skills/calmer/scripts/core/drift/cap.mjs";
import { loadRows } from "../../plugins/calmer/skills/calmer/scripts/core/drift/contracts.mjs";
import { driftStatePath, loadDriftState } from "../../plugins/calmer/skills/calmer/scripts/core/drift/store.mjs";
import { diffTools, toolListFinding, toolListResults, toolRowOf } from "../../plugins/calmer/skills/calmer/scripts/core/drift/tool-list.mjs";
import { IncompatibleFormat, createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { SKILL_DIR, tmpDir } from "../seams/lib/tmp.mjs";
import { fakeExec } from "./lib/fakes.mjs";
import { NOW } from "./lib/rows.mjs";

const rows = loadRows(join(SKILL_DIR, "assets/contracts"));
const row = toolRowOf(rows, "codex");
const pinned = row.tools.hooked;
const exec = () => fakeExec({ "codex --version": { stdout: "codex-cli 0.150.0" } });
const check = (home, extra = {}) => driftCheck({ home, skillDir: SKILL_DIR, now: NOW, exec: exec(), rows: rows.filter((candidate) => candidate.surface === "codex"), ...extra });

test("C101: the shipped Codex row pins the tools that Codex runs and the pinned list passes", () => {
  assert.equal(row.id, "codex.tool-list");
  assert.equal(row.lock, false);
  assert.deepEqual(toolListFinding(row, pinned), { row, status: "ok" });
});

test("C101: one more tool than the pinned list is a yellow finding that names the tool", () => {
  const finding = toolListFinding(row, [...pinned, "new_tool"]);
  assert.deepEqual([finding.status, finding.cause], ["warn", "changed"]);
  assert.match(finding.detail, /new: new_tool/);
});

test("C101: one fewer tool than the pinned list is a yellow finding that names the tool", () => {
  const finding = toolListFinding(row, pinned.filter((name) => name !== "apply_patch"));
  assert.equal(finding.status, "warn");
  assert.match(finding.detail, /gone: apply_patch/);
});

test("the difference of two lists is sorted and names each side", () => {
  assert.deepEqual(diffTools(["b", "a"], ["c", "a", "d"]), { added: ["c", "d"], removed: ["b"] });
});

test("a list for a client with no pinned row, or no list at all, makes no result", () => {
  assert.deepEqual(toolListResults(rows, { claude: ["Bash"] }), []);
  assert.deepEqual(toolListResults(rows, { codex: "Bash" }), []);
  assert.deepEqual(toolListResults(rows, {}), []);
  assert.equal(toolListResults(rows, { codex: pinned }).length, 1);
});

test("C101: doctor shows a yellow line that names the tool, opens a group, and never caps", async (t) => {
  const home = tmpDir(t, "drift-tools-");
  const result = await check(home, { tools: { codex: [...pinned, "new_tool"] } });
  assert.equal(result.level, "warn");
  assert.equal(result.loud, false);
  assert.match(result.message, /codex now runs a different set of tools than Calmer has tested: the list of tools differs \(new: new_tool\)/);
  assert.equal(result.state.groups["codex@0.150.0"].rows["codex.tool-list"].severity, "warn");
  assert.equal(capAuthority({ authority: "scoped", loaded: { status: "ok", state: result.state }, rows, client: "codex" }), "scoped");
});

test("with the pinned list the doctor line does not mention the tools", async (t) => {
  const result = await check(tmpDir(t, "drift-tools-"), { tools: { codex: pinned } });
  assert.ok(!result.message.includes("different set of tools"));
});

test("without an atomic port the doctor check writes nothing", async (t) => {
  const home = tmpDir(t, "drift-tools-");
  await check(home);
  assert.deepEqual(readdirSync(home), []);
});

test("with an atomic port doctor saves the state, so the next read sees the finding", async (t) => {
  const home = tmpDir(t, "drift-tools-");
  const atomic = createFsAtomic({ sinks: loadSinks(join(SKILL_DIR, "assets/sinks")), masker: seededMasker() });
  await check(home, { atomic, tools: { codex: [...pinned, "new_tool"] } });
  assert.equal(loadDriftState(home).state.groups["codex@0.150.0"].rows["codex.tool-list"].severity, "warn");
});

test("doctor moves a corrupt state file aside and starts again", async (t) => {
  const home = tmpDir(t, "drift-tools-");
  mkdirSync(join(home, "state"), { recursive: true });
  writeFileSync(driftStatePath(home), "{broken");
  const atomic = createFsAtomic({ sinks: loadSinks(join(SKILL_DIR, "assets/sinks")), masker: seededMasker() });
  const result = await check(home, { atomic });
  assert.equal(result.level === "ok" || result.level === "warn", true);
  assert.equal(loadDriftState(home).status, "ok");
  assert.equal(readdirSync(join(home, "state")).length, 2);
});

test("doctor never rewrites a state file from a newer Calmer and fails with the format error", async (t) => {
  const home = tmpDir(t, "drift-tools-");
  mkdirSync(join(home, "state"), { recursive: true });
  writeFileSync(driftStatePath(home), JSON.stringify({ v: 99 }));
  const atomic = createFsAtomic({ sinks: loadSinks(join(SKILL_DIR, "assets/sinks")), masker: seededMasker() });
  await assert.rejects(check(home, { atomic }), (error) => error instanceof IncompatibleFormat);
  assert.equal(readFileSync(driftStatePath(home), "utf8"), JSON.stringify({ v: 99 }));
});

test("a corrupt file read without an atomic port is flagged loud and left alone", async (t) => {
  const home = tmpDir(t, "drift-tools-");
  mkdirSync(join(home, "state"), { recursive: true });
  writeFileSync(driftStatePath(home), "{broken");
  const result = await check(home);
  assert.deepEqual([result.level, result.loud], ["warn", true]);
  assert.equal(readFileSync(driftStatePath(home), "utf8"), "{broken");
});
