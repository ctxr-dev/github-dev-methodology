import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/drift.mjs";
import { applyResults, emptyState } from "../../plugins/calmer/skills/calmer/scripts/core/drift/state.mjs";
import { saveDriftState } from "../../plugins/calmer/skills/calmer/scripts/core/drift/store.mjs";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { SKILL_DIR, tmpDir } from "../seams/lib/tmp.mjs";
import { fakeExec } from "./lib/fakes.mjs";
import { NOW, broken, passing, row } from "./lib/rows.mjs";

const OFFER = JSON.parse(readFileSync(join(SKILL_DIR, "assets/contribute/copy.json"), "utf8")).texts["CT-REPORT"];
const sinks = loadSinks(join(SKILL_DIR, "assets/sinks"));
const ghVersion = row({ id: "gh.version", lock: false, tier: "session", run: ["gh", "--version"], expect: { exit: 0, version: { parse: "gh version (\\d+\\.\\d+\\.\\d+)" } } });
const apiOptions = row({ id: "gh.api-options", tier: "doctor", run: ["gh", "api", "--help"], expect: { has: ["--include"] } });

function context(t, extra = {}) {
  const home = tmpDir(t, "drift-offer-");
  return { home, atomic: createFsAtomic({ sinks, masker: seededMasker() }), now: Date.parse(NOW), rows: [ghVersion, apiOptions], exec: fakeExec({}), who: { home: "/Users/dana", user: "dana" }, ...extra };
}

async function seed(ctx, results = [passing(ghVersion, "2.110.0"), broken(apiOptions, { output: "Usage: gh api" })]) {
  const state = emptyState();
  applyResults(state, results, NOW);
  await saveDriftState({ atomic: ctx.atomic, home: ctx.home, loaded: { status: "missing" }, state });
}

test("a written report ends with the approved offer to send a fix, once, after the line that names the report", async (t) => {
  const ctx = context(t);
  await seed(ctx);
  const result = await run(["report", "gh@2.110.0"], ctx);
  assert.equal(result.exit, 0);
  assert.equal(result.lines.length, 2);
  assert.match(result.lines[0], /^The report is written to \S+\. Calmer sends nothing by itself\.$/);
  assert.equal(result.lines[1], OFFER);
  assert.equal(result.data.offer, OFFER);
});

test("the offer prints on every report: drift keeps no session state, so a second report offers again", async (t) => {
  const ctx = context(t);
  await seed(ctx);
  const first = await run(["report", "gh@2.110.0"], ctx);
  const second = await run(["report", "gh@2.110.0"], ctx);
  assert.equal(first.lines.at(-1), OFFER);
  assert.equal(second.lines.at(-1), OFFER);
});

test("no report written means no offer: a client below its floor, a list and a dismissal print none", async (t) => {
  const ctx = context(t);
  const floorRow = row({ id: "claude.version", surface: "claude", expect: { version: { parse: "(\\d+)", min: "2.1.145" } } });
  await seed(ctx, [{ row: floorRow, status: "broken", cause: "too-old", detail: "x", version: "2.1.100" }]);
  const floor = await run(["report", "claude@2.1.100"], { ...ctx, rows: [floorRow] });
  const listed = await run([], { ...ctx, rows: [floorRow] });
  const dismissed = await run(["dismiss", "claude@2.1.100"], { ...ctx, rows: [floorRow] });
  for (const result of [floor, listed, dismissed]) {
    assert.ok(!result.lines.includes(OFFER), result.lines.join("\n"));
    assert.equal(result.data.offer, undefined);
  }
});
