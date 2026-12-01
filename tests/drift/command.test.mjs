import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run, meta } from "../../plugins/calmer/skills/calmer/scripts/commands/drift.mjs";
import { driftCheck } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/selfheal-drift.mjs";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { applyResults, emptyState } from "../../plugins/calmer/skills/calmer/scripts/core/drift/state.mjs";
import { driftStatePath, loadDriftState, saveDriftState } from "../../plugins/calmer/skills/calmer/scripts/core/drift/store.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { SKILL_DIR, tmpDir } from "../seams/lib/tmp.mjs";
import { fakeExec } from "./lib/fakes.mjs";
import { NOW, broken, passing, row } from "./lib/rows.mjs";

const sinks = loadSinks(join(SKILL_DIR, "assets/sinks"));
const ghVersion = row({ id: "gh.version", lock: false, tier: "session", run: ["gh", "--version"], expect: { exit: 0, version: { parse: "gh version (\\d+\\.\\d+\\.\\d+)" } } });
const apiOptions = row({ id: "gh.api-options", tier: "doctor", run: ["gh", "api", "--help"], expect: { has: ["--include"] } });
const rows = [ghVersion, apiOptions];
const exec = () => fakeExec({ "gh --version": { stdout: "gh version 2.110.0" }, "gh api --help": { stdout: "Usage: gh api --include" } });

function context(t, extra = {}) {
  const home = tmpDir(t, "drift-cmd-");
  return { home, atomic: createFsAtomic({ sinks, masker: seededMasker() }), now: Date.parse(NOW), rows, exec: exec(), who: { home: "/Users/dana", user: "dana" }, ...extra };
}

async function seed(ctx) {
  const state = emptyState();
  applyResults(state, [passing(ghVersion, "2.110.0"), broken(apiOptions, { output: "Usage: gh api" })], NOW);
  await saveDriftState({ atomic: ctx.atomic, home: ctx.home, loaded: { status: "missing" }, state });
}

test("the command declares a description, no surface, no need, usage and a canary that touches nothing", async () => {
  assert.ok(meta.description.length > 0 && meta.usage.includes("report <id>"));
  assert.equal(meta.summary, undefined);
  assert.equal(meta.surfaces, "none");
  assert.deepEqual(meta.needs, []);
  const result = await run(meta.canary.args, {});
  assert.equal(result.exit, EXIT.usage);
});

test("with nothing recorded, the list says nothing has changed", async (t) => {
  const result = await run([], context(t));
  assert.deepEqual([result.exit, result.lines], [EXIT.ok, ["Nothing has changed in the tools that Calmer relies on."]]);
});

test("two failing rows of one tool version list as one group", async (t) => {
  const ctx = context(t);
  const state = emptyState();
  applyResults(state, [passing(ghVersion, "2.110.0"), broken(apiOptions), broken(row({ id: "gh.pr-merge-flags" }))], NOW);
  await saveDriftState({ atomic: ctx.atomic, home: ctx.home, loaded: { status: "missing" }, state });
  const result = await run([], ctx);
  assert.equal(result.lines.length, 1);
  assert.match(result.lines[0], /^gh@2\.110\.0 \[open\]: /);
  assert.deepEqual(result.data.groups, [{ id: "gh@2.110.0", status: "open" }]);
});

test("a report is written, marked reported, and nothing else is sent", async (t) => {
  const ctx = context(t);
  await seed(ctx);
  const result = await run(["report", "gh@2.110.0"], ctx);
  assert.equal(result.exit, EXIT.ok);
  assert.equal(result.data.written, true);
  assert.ok(existsSync(join(ctx.home, "drift", "2026-12-01-gh.md")));
  assert.equal(loadDriftState(ctx.home).state.groups["gh@2.110.0"].status, "reported");
  assert.deepEqual(ctx.exec.calls, []);
});

test("a group for a client below its floor offers no report", async (t) => {
  const ctx = context(t);
  const floorRow = row({ id: "claude.version", surface: "claude", expect: { version: { parse: "(\\d+)", min: "2.1.145" } } });
  const state = emptyState();
  applyResults(state, [{ row: floorRow, status: "broken", cause: "too-old", detail: "x", version: "2.1.100" }], NOW);
  await saveDriftState({ atomic: ctx.atomic, home: ctx.home, loaded: { status: "missing" }, state });
  const result = await run(["report", "claude@2.1.100"], { ...ctx, rows: [floorRow] });
  assert.equal(result.data.written, false);
  assert.match(result.lines[0], /^Update claude to 2\.1\.145 or newer/);
  assert.ok(!existsSync(join(ctx.home, "drift")));
});

test("an unknown or malformed group id is refused and writes nothing", async (t) => {
  const ctx = context(t);
  await seed(ctx);
  for (const id of ["nope@1.0.0", "zz", "../../etc", "gh@2.110.0/../x", undefined]) {
    const result = await run(["report", id], ctx);
    assert.equal(result.exit, EXIT.usage, String(id));
  }
  assert.ok(!existsSync(join(ctx.home, "drift")));
});

test("dismissing a group stops it from being listed as open and is remembered", async (t) => {
  const ctx = context(t);
  await seed(ctx);
  assert.equal((await run(["dismiss", "gh@2.110.0"], ctx)).exit, EXIT.ok);
  assert.equal(loadDriftState(ctx.home).state.groups["gh@2.110.0"].status, "dismissed");
  assert.equal((await run([], ctx)).lines[0], "Nothing has changed in the tools that Calmer relies on.");
  assert.equal((await run(["dismiss", "gh@9.9.9"], ctx)).exit, EXIT.usage);
});

test("a corrupt state file is reported and left exactly as it was by every verb", async (t) => {
  const ctx = context(t);
  mkdirSync(join(ctx.home, "state"), { recursive: true });
  writeFileSync(driftStatePath(ctx.home), "{broken");
  for (const args of [[], ["check"], ["report", "gh@2.110.0"], ["dismiss", "gh@2.110.0"]]) {
    const result = await run(args, ctx);
    assert.equal(result.exit, EXIT.error, args.join(" "));
    assert.match(result.lines[0], /damaged/);
  }
  assert.equal(readFileSync(driftStatePath(ctx.home), "utf8"), "{broken");
  assert.deepEqual(readdirSync(join(ctx.home, "state")), ["drift.json"]);
});

test("a state file from a newer Calmer exits 6 and is never rewritten", async (t) => {
  const ctx = context(t);
  mkdirSync(join(ctx.home, "state"), { recursive: true });
  writeFileSync(driftStatePath(ctx.home), JSON.stringify({ v: 99 }));
  for (const args of [[], ["check"], ["report", "gh@2.110.0"]]) assert.equal((await run(args, ctx)).exit, EXIT.incompatible, args.join(" "));
  assert.equal(readFileSync(driftStatePath(ctx.home), "utf8"), JSON.stringify({ v: 99 }));
});

test("check runs every row, records the date, and says how many were not checked", async (t) => {
  const ctx = context(t, { exec: fakeExec({ "gh --version": { stdout: "gh version 2.110.0" } }) });
  const result = await run(["check"], ctx);
  assert.equal(result.exit, EXIT.ok);
  assert.deepEqual([result.data.count, result.data.broken, result.data.skipped], [2, 0, 1]);
  assert.match(result.lines.at(-1), /^not checked: gh\.api-options/);
  assert.equal(loadDriftState(ctx.home).state.session_checked_at, NOW);
});

test("a session check runs once in 24 hours and a second one in the same day does nothing", async (t) => {
  const ctx = context(t);
  assert.equal((await run(["check", "--session"], ctx)).data.ran, true);
  const again = await run(["check", "--session"], { ...ctx, exec: fakeExec({}), now: Date.parse(NOW) + 3_600_000 });
  assert.deepEqual([again.data.ran, again.lines], [false, []]);
});

test("a changed command is recorded and then resolved when it passes again", async (t) => {
  const ctx = context(t, { exec: fakeExec({ "gh --version": { stdout: "gh version 2.110.0" }, "gh api --help": { stdout: "nothing useful" } }) });
  const first = await run(["check"], ctx);
  assert.equal(first.data.broken, 1);
  assert.equal(loadDriftState(ctx.home).state.groups["gh@2.110.0"].status, "open");
  await run(["check"], { ...ctx, exec: exec() });
  assert.equal(loadDriftState(ctx.home).state.groups["gh@2.110.0"].status, "resolved");
});

test("the doctor check lists open groups, marks a broken lock row loud, and never writes", async (t) => {
  const home = tmpDir(t, "drift-doctor-");
  const check = await driftCheck({ home, skillDir: SKILL_DIR, now: NOW, exec: fakeExec({ "gh --version": { stdout: "gh version 2.110.0" }, "gh api --help": { stdout: "nothing" } }), rows });
  assert.equal(check.level, "warn");
  assert.equal(check.loud, true);
  assert.ok(!existsSync(join(home, "state")));
  const clean = await driftCheck({ home, skillDir: SKILL_DIR, now: NOW, exec: exec(), rows });
  assert.equal(clean.id, "drift");
});
