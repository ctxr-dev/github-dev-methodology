import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/drift.mjs";
import { loadCopy } from "../../plugins/calmer/skills/calmer/scripts/core/drift/copy.mjs";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { applyResults, emptyState } from "../../plugins/calmer/skills/calmer/scripts/core/drift/state.mjs";
import { saveDriftState } from "../../plugins/calmer/skills/calmer/scripts/core/drift/store.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { SKILL_DIR, tmpDir } from "../seams/lib/tmp.mjs";
import { fakeExec } from "./lib/fakes.mjs";
import { NOW, broken, passing, row } from "./lib/rows.mjs";

const copy = loadCopy(join(SKILL_DIR, "assets", "drift-copy"));
const ghVersion = row({ id: "gh.version", lock: false, tier: "session", run: ["gh", "--version"], expect: { exit: 0, version: { parse: "gh version (\\d+\\.\\d+\\.\\d+)" } } });
const apiOptions = row({ id: "gh.api-options", tier: "doctor", run: ["gh", "api", "--help"], expect: { has: ["--include"] } });
const GROUP = "gh@2.110.0";

async function seeded(t) {
  const home = tmpDir(t, "drift-reported-");
  const atomic = createFsAtomic({ sinks: loadSinks(join(SKILL_DIR, "assets/sinks")), masker: seededMasker() });
  const state = emptyState();
  applyResults(state, [passing(ghVersion, "2.110.0"), broken(apiOptions, { output: "Usage: gh api" })], NOW);
  await saveDriftState({ atomic, home, loaded: { status: "missing" }, state });
  return { home, atomic, now: Date.parse(NOW), rows: [ghVersion, apiOptions], exec: fakeExec({}), who: { home: "/Users/dana", user: "dana" } };
}

test("a group that is still open is listed with the question to write a report", async (t) => {
  const ctx = await seeded(t);
  const { lines } = await run([], ctx);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^gh@2\.110\.0 \[open\]: /);
  assert.ok(lines[0].includes(copy.notice.ask));
});

test("a group whose report is already written is listed without the question to write one", async (t) => {
  const ctx = await seeded(t);
  await run(["report", GROUP], ctx);
  const { lines, data } = await run([], ctx);
  assert.deepEqual(data.groups, [{ id: GROUP, status: "reported" }]);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^gh@2\.110\.0 \[reported\]: A tool that Calmer relies on has changed: gh 2\.110\.0\./);
  assert.ok(!lines[0].includes(copy.notice.ask));
  for (const option of copy.notice.options) assert.ok(!lines[0].includes(option));
});
