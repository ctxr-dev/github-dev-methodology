import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { IncompatibleFormat, createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { applyResults, emptyState } from "../../plugins/calmer/skills/calmer/scripts/core/drift/state.mjs";
import { STATE_KIND, driftStatePath, loadDriftState, repairDriftState, saveDriftState } from "../../plugins/calmer/skills/calmer/scripts/core/drift/store.mjs";
import { SEED, seededMasker } from "../seams/lib/masker.mjs";
import { SKILL_DIR, tmpDir } from "../seams/lib/tmp.mjs";
import { NOW, broken, row } from "./lib/rows.mjs";

const sinks = loadSinks(join(SKILL_DIR, "assets/sinks"));
const setup = (t) => ({ home: tmpDir(t, "drift-store-"), atomic: createFsAtomic({ sinks, masker: seededMasker() }) });
const plant = (home, text) => {
  mkdirSync(join(home, "state"), { recursive: true });
  writeFileSync(driftStatePath(home), text);
};

test("the state kind is mapped and the file sits under state", (t) => {
  const { home } = setup(t);
  assert.equal(sinks.kinds.get(STATE_KIND).mode, "machine");
  assert.equal(driftStatePath(home), join(home, "state", "drift.json"));
});

test("a saved state reads back, with mode 0600", async (t) => {
  const { home, atomic } = setup(t);
  const state = emptyState();
  applyResults(state, [broken(row())], NOW);
  assert.deepEqual(await saveDriftState({ atomic, home, loaded: loadDriftState(home), state }), { saved: true });
  assert.equal(statSync(driftStatePath(home)).mode & 0o777, 0o600);
  assert.deepEqual(loadDriftState(home).state, state);
});

test("a token in the kept tool output is masked before it reaches the file", async (t) => {
  const { home, atomic } = setup(t);
  const state = emptyState();
  applyResults(state, [broken(row(), { output: `leaked ${SEED}` })], NOW);
  await saveDriftState({ atomic, home, loaded: { status: "missing" }, state });
  assert.ok(!readFileSync(driftStatePath(home), "utf8").includes(SEED));
});

test("a corrupt, newer or unreadable file is never overwritten by a save", async (t) => {
  for (const status of ["corrupt", "newer", "unreadable"]) {
    const { home, atomic } = setup(t);
    plant(home, "{keep me");
    const result = await saveDriftState({ atomic, home, loaded: { status }, state: emptyState() });
    assert.deepEqual(result, { saved: false, reason: status });
    assert.equal(readFileSync(driftStatePath(home), "utf8"), "{keep me");
  }
});

test("doctor moves a file that is not JSON aside and starts again", async (t) => {
  const { home, atomic } = setup(t);
  plant(home, "{broken");
  const repaired = await repairDriftState({ atomic, home });
  assert.equal(repaired.status, "moved-aside");
  assert.equal(repaired.loaded.status, "missing");
  assert.ok(!existsSync(driftStatePath(home)));
  const moved = readdirSync(join(home, "state")).filter((name) => name.startsWith("drift.json.corrupt-"));
  assert.equal(moved.length, 1);
  assert.equal(readFileSync(join(home, "state", moved[0]), "utf8"), "{broken");
});

test("doctor replaces a file that is JSON but not a state", async (t) => {
  const { home, atomic } = setup(t);
  plant(home, JSON.stringify({ v: 2, groups: 5 }));
  const repaired = await repairDriftState({ atomic, home });
  assert.equal(repaired.status, "replaced");
  assert.equal(repaired.loaded.status, "ok");
});

test("doctor never rewrites a file from a newer Calmer and the error exits 6", async (t) => {
  const { home, atomic } = setup(t);
  plant(home, JSON.stringify({ v: 99 }));
  await assert.rejects(repairDriftState({ atomic, home }), (error) => error instanceof IncompatibleFormat && error.exitCode === 6);
  assert.equal(readFileSync(driftStatePath(home), "utf8"), JSON.stringify({ v: 99 }));
});

test("a good or missing file needs no repair", async (t) => {
  const { home, atomic } = setup(t);
  assert.equal((await repairDriftState({ atomic, home })).status, "missing");
  await saveDriftState({ atomic, home, loaded: { status: "missing" }, state: emptyState() });
  assert.equal((await repairDriftState({ atomic, home })).status, "ok");
});
