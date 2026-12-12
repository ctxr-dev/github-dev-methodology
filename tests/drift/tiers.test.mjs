import assert from "node:assert/strict";
import { test } from "node:test";
import { runChecks, runDoctorCheck, runSessionCheck, selectRows, tableOf } from "../../plugins/calmer/skills/calmer/scripts/core/drift/tiers.mjs";
import { applyResults, emptyState } from "../../plugins/calmer/skills/calmer/scripts/core/drift/state.mjs";
import { fakeExec, fakeProbe } from "./lib/fakes.mjs";
import { NOW, later, loadedOk, row } from "./lib/rows.mjs";

const versionRow = (id, surface, version) => row({ id, surface, tier: "session", run: [surface, "--version"], expect: { exit: 0, version: { parse: `${surface} (\\d+\\.\\d+\\.\\d+)` } }, lock: false, files: [] });
const ghVersion = versionRow("gh.version", "gh");
const gitVersion = versionRow("git.version", "git");
const ghHelp = row({ id: "gh.api-options", surface: "gh", tier: "doctor", run: ["gh", "api", "--help"], expect: { has: ["--include"] } });
const slowRow = row({ id: "gh.slow", surface: "gh", tier: "doctor", run: ["gh", "pr", "--help"], expect: {}, slow: true });
const payloadRow = row({ id: "claude.hook-payload", surface: "claude", kind: "events", tier: "runtime", events: { PreToolUse: ["cwd"] }, client: "claude" });
const restRow = row({ id: "github.rest-versions", surface: "github", kind: "rest", tier: "session", rest: { path: "versions" }, expect: {}, run: undefined });
const schemaRow = row({ id: "github.graphql-merge-class", surface: "github", kind: "schema", tier: "doctor", schema: { mutations: {} }, run: undefined });
const dataRow = row({ id: "secrets.pattern-data", surface: "secrets", kind: "data", tier: "session", data: { source: "secrets-patterns" }, run: undefined, lock: false });

const table = [ghVersion, gitVersion, ghHelp, slowRow, payloadRow, restRow, schemaRow, dataRow];
const exec = () => fakeExec({ "gh --version": { stdout: "gh 2.110.0" }, "git --version": { stdout: "git 2.56.1" }, "gh api --help": { stdout: "--include" }, "gh pr --help": { stdout: "x" } });
const okProbe = (found) => fakeProbe(found, { status: "ok" });

test("the session tier selects only the session rows that can run, and the doctor tier adds the rest", () => {
  assert.deepEqual(selectRows(table, { tier: "session" }).map((found) => found.id), ["gh.version", "git.version", "github.rest-versions", "secrets.pattern-data"]);
  assert.deepEqual(selectRows(table, { tier: "doctor" }).map((found) => found.id), ["gh.version", "git.version", "gh.api-options", "gh.slow", "github.rest-versions", "github.graphql-merge-class", "secrets.pattern-data"]);
});

test("a row that carries no tier, or a runtime tier, is never run on demand", () => {
  assert.deepEqual(selectRows([row({ tier: undefined }), payloadRow], { tier: "doctor" }), []);
});

test("an id filter keeps only the rows named", () => {
  assert.deepEqual(selectRows(table, { tier: "doctor", only: ["gh.api-options"] }).map((found) => found.id), ["gh.api-options"]);
});

test("with no GitHub probe, a GitHub row reads NOT CHECKED and makes no request", async () => {
  const results = await runChecks({ rows: table, probes: [], vars: {}, exec: exec(), tier: "doctor", now: NOW });
  const github = results.filter((result) => result.row.surface === "github");
  assert.deepEqual(github.map((result) => result.status), ["unknown", "unknown"]);
});

test("the table of a profile with GitHub gains the rows of its probes and runs them", async () => {
  const probes = [okProbe(restRow), okProbe(schemaRow)];
  const rows = tableOf([ghVersion], probes);
  assert.deepEqual(rows.map((found) => found.id), ["gh.version", "github.rest-versions", "github.graphql-merge-class"]);
  const results = await runChecks({ rows, probes, vars: {}, exec: exec(), tier: "doctor", now: NOW });
  assert.deepEqual(results.map((result) => result.status), ["ok", "ok", "ok"]);
  assert.equal(probes[0].calls.length, 1);
});

test("a probe that throws is NOT CHECKED and the others still run", async () => {
  const exploding = fakeProbe(restRow, () => { throw new Error("boom"); });
  const statuses = await runChecks({ rows: tableOf([ghVersion], [exploding]), probes: [exploding], vars: {}, exec: exec(), tier: "session", now: NOW })
    .then((results) => results.map((result) => result.status), (error) => [`rejected: ${error.message}`]);
  assert.deepEqual(statuses, ["ok", "unknown"]);
});

test("every row of the doctor tier is checked and the date is recorded", async () => {
  const probes = [okProbe(restRow), okProbe(schemaRow)];
  const done = await runDoctorCheck({ rows: tableOf([ghVersion, gitVersion, ghHelp, slowRow], probes), probes, loaded: loadedOk(emptyState()), exec: exec(), now: NOW });
  assert.equal(done.results.length, 6);
  assert.equal(done.state.session_checked_at, NOW);
});

test("the session check runs the daily rows and records a version the first time", async () => {
  const done = await runSessionCheck({ rows: tableOf([ghVersion, gitVersion, ghHelp]), loaded: { status: "missing" }, exec: exec(), now: NOW });
  assert.deepEqual(done.results.map((result) => result.row.id), ["gh.version", "git.version", "gh.api-options"]);
  assert.equal(done.state.versions.gh, "2.110.0");
  assert.equal(done.state.session_checked_at, NOW);
});

test("a version that changed is a trigger: the doctor-tier rows of that tool run, not an alarm", async () => {
  const state = emptyState();
  state.versions.gh = "2.104.0";
  const done = await runSessionCheck({ rows: [ghVersion, gitVersion, ghHelp], loaded: loadedOk(state), exec: exec(), now: later(30) });
  assert.deepEqual(done.results.map((result) => result.row.id), ["gh.version", "git.version", "gh.api-options"]);
  assert.deepEqual(done.events, []);
});

test("a version that did not change triggers nothing and slow rows never run in a session", async () => {
  const state = emptyState();
  state.versions = { gh: "2.110.0", git: "2.56.1" };
  const done = await runSessionCheck({ rows: [ghVersion, gitVersion, ghHelp, slowRow], loaded: loadedOk(state), exec: exec(), now: later(30) });
  assert.deepEqual(done.results.map((result) => result.row.id), ["gh.version", "git.version"]);
  const changed = emptyState();
  changed.versions = { gh: "1.0.0", git: "2.56.1" };
  const again = await runSessionCheck({ rows: [ghVersion, gitVersion, ghHelp, slowRow], loaded: loadedOk(changed), exec: exec(), now: later(30) });
  assert.ok(!again.results.some((result) => result.row.id === "gh.slow"));
});

test("an unresolved group makes its tool's rows run again", async () => {
  const state = emptyState();
  state.versions = { gh: "2.110.0", git: "2.56.1" };
  applyResults(state, [{ row: ghHelp, status: "broken", detail: "x" }], NOW);
  const done = await runSessionCheck({ rows: [ghVersion, gitVersion, ghHelp], loaded: loadedOk(state), exec: exec(), now: later(30) });
  assert.ok(done.results.some((result) => result.row.id === "gh.api-options"));
  assert.equal(done.state.groups["gh@2.110.0"].status, "resolved");
});

test("a missing or corrupt state starts from an empty one without throwing", async () => {
  for (const status of ["missing", "corrupt", "newer", "unreadable"]) {
    const done = await runSessionCheck({ rows: [ghVersion], loaded: { status }, exec: exec(), now: NOW });
    assert.equal(done.state.versions.gh, "2.110.0", status);
  }
});

test("one command that two rows share is spawned once in a session", async () => {
  const twin = row({ ...ghVersion, id: "gh.twin" });
  const runner = exec();
  await runSessionCheck({ rows: [ghVersion, twin], loaded: { status: "missing" }, exec: runner, now: NOW });
  assert.equal(runner.calls.length, 1);
});
