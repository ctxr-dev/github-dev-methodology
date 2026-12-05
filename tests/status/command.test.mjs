import assert from "node:assert/strict";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { baseSnapshot, POLICY, REVIEWERS } from "../outcomes/lib/world.mjs";
import { git, makeEnv } from "../worktrees/lib/env.mjs";
import { load, readJson, SCRIPTS } from "./lib/paths.mjs";

const { run: runStatus, meta } = await load("commands/status.mjs");
const { run: runWork } = await load("commands/work.mjs");
const { NO_PULL_SOURCE } = await load("core/status/services.mjs");
const { compileSchema } = await load("core/data.mjs");
const { main } = await import(join(SCRIPTS, "calmer.mjs"));

const schema = compileSchema(readJson("tests/fixtures/contracts/schemas/status.schema.json"));
const output = { line: async () => {}, lines: async () => {}, errorLine: async () => {}, json: async () => {} };
const GROUP_KEYS = ["needs_you", "waiting", "holds_lease", "done", "foreign"];

const ctxOf = (env, extra = {}, runtimeExtra = {}) => ({ output, runtime: env.runtime(undefined, runtimeExtra), ...extra });
const claim = async (env, key, branch) => {
  const worked = await runWork([key, "--branch", branch], { output, runtime: env.runtime() });
  assert.equal(worked.exit, 0, worked.lines?.join("\n"));
  return worked;
};
const snapshotTree = (dir) => readdirSync(dir, { recursive: true }).sort().map((name) => `${name}:${statSync(join(dir, name)).size}:${statSync(join(dir, name)).mtimeMs}`);
const pullsOf = (map) => ({ pullFor: async ({ branch }) => map[branch] ?? null });

test("an empty repo is one line, exit 0 and five empty groups that pass the frozen schema", async (t) => {
  const env = makeEnv(t);
  const result = await runStatus([], ctxOf(env));
  assert.equal(result.exit, 0);
  assert.equal(result.lines.length, 1);
  assert.deepEqual(Object.keys(result.data), GROUP_KEYS);
  assert.deepEqual(Object.values(result.data).flat(), []);
  assert.deepEqual(schema({ data: result.data }), []);
  assert.deepEqual(result.warnings, []);
});

test("a held lease is a row that agrees with the lease, the branch, the path and the time it was taken", async (t) => {
  const env = makeEnv(t);
  await claim(env, "ABC-1", "feat/abc-one");
  const result = await runStatus([], ctxOf(env));
  assert.equal(result.exit, 0, result.lines.join("\n"));
  const [row] = result.data.holds_lease;
  assert.deepEqual([row.group, row.repo, row.key, row.branch, row.pr, row.state, row.reason, row.needs_you], ["holds_lease", "acme/widgets", "ABC-1", "feat/abc-one", null, null, null, false]);
  assert.match(row.path, /feat-abc-one$/);
  assert.equal(row.since, new Date(env.clock.now).toISOString());
  assert.deepEqual(schema({ data: result.data }), []);
  assert.ok(result.lines.some((line) => line.includes("ABC-1") && line.includes("no pull request is open yet")));
});

test("a worktree that no lease owns is foreign, a detached one included, and the main checkout is not", async (t) => {
  const env = makeEnv(t);
  await claim(env, "ABC-1", "feat/abc-one");
  const detached = join(env.base, "stray-detached");
  const named = join(env.base, "stray-named");
  git(env.repo, "worktree", "add", "--detach", detached, "HEAD");
  git(env.repo, "worktree", "add", "-b", "scratch/x", named, "HEAD");
  const result = await runStatus([], ctxOf(env));
  const found = result.data.foreign.map((row) => [row.path.split("/").pop(), row.branch, row.key, row.pr, row.state, row.reason, row.since, row.needs_you]);
  assert.deepEqual(found.sort(), [["stray-detached", null, null, null, null, null, null, false], ["stray-named", "scratch/x", null, null, null, null, null, false]]);
  assert.equal(result.data.foreign.some((row) => row.path === env.repo), false);
  assert.equal(result.data.holds_lease.length, 1);
});

test("a worktree is matched to its lease by its recorded path and not by its branch name", async (t) => {
  const env = makeEnv(t);
  await claim(env, "ABC-1", "feat/abc-one");
  const [row] = (await runStatus([], ctxOf(env))).data.holds_lease;
  git(row.path, "branch", "-m", "renamed/by-hand");
  const after = await runStatus([], ctxOf(env));
  assert.deepEqual(after.data.foreign, []);
  assert.deepEqual(after.data.holds_lease.map((item) => [item.key, item.branch]), [["ABC-1", "renamed/by-hand"]]);
});

test("status writes nothing: the Calmer home and the repository are the same before and after", async (t) => {
  const env = makeEnv(t);
  await claim(env, "ABC-1", "feat/abc-one");
  git(env.repo, "worktree", "add", "--detach", join(env.base, "stray"), "HEAD");
  const before = [snapshotTree(env.home), git(env.repo, "status", "--porcelain"), git(env.repo, "worktree", "list", "--porcelain")];
  await runStatus([], ctxOf(env));
  await runStatus([], ctxOf(env));
  assert.deepEqual([snapshotTree(env.home), git(env.repo, "status", "--porcelain"), git(env.repo, "worktree", "list", "--porcelain")], before);
});

const reviewed = { reviewers: { dana: REVIEWERS.dana }, policy: POLICY };

test("a pull request read from the host gives the verdict of attention, with the worktree tip passed to the lookup", async (t) => {
  const env = makeEnv(t);
  const worked = await claim(env, "ABC-1", "feat/abc-one");
  const tip = git(worked.data.lease.path ?? env.repo, "rev-parse", "HEAD");
  const looked = [];
  const read = [];
  const evidence = { pullFor: async (query) => { looked.push(query); return { state: "open", number: 12 }; } };
  const changeHost = { snapshot: async (ref) => { read.push(ref.id); return { ...baseSnapshot(), checks: [{ name: "test", required: true, state: "completed", result: "needs_action", attempt: 1, failureClass: null }], ci: { state: "completed", result: "needs_action" } }; } };
  const result = await runStatus([], ctxOf(env, { changeHost, ...reviewed }, { evidence }));
  assert.equal(result.exit, 0, result.lines.join("\n"));
  assert.deepEqual(looked, [{ branch: "feat/abc-one", tip }]);
  assert.deepEqual(read, ["github.com/acme/widgets#12"]);
  assert.deepEqual(result.data.needs_you.map((row) => [row.key, row.pr, row.state, row.reason, row.needs_you]), [["ABC-1", 12, "you", "check_action_required", true]]);
  assert.deepEqual(schema({ data: result.data }), []);
});

test("a pull request given by its url is read the same way as one given by its number", async (t) => {
  const env = makeEnv(t);
  await claim(env, "ABC-1", "feat/abc-one");
  const read = [];
  const evidence = pullsOf({ "feat/abc-one": { state: "merged", url: "https://github.com/acme/widgets/pull/31" } });
  const changeHost = { snapshot: async (ref) => { read.push(ref.number); return baseSnapshot(); } };
  const result = await runStatus([], ctxOf(env, { changeHost, ...reviewed }, { evidence }));
  assert.deepEqual(read, [31]);
  assert.deepEqual(result.data.done.map((row) => [row.pr, row.state, row.reason]), [[31, "done", "merged"]]);
});

test("the profile branches-only makes no host call at all and prints the lease and worktree rows", async (t) => {
  const env = makeEnv(t);
  await claim(env, "ABC-1", "feat/abc-one");
  git(env.repo, "worktree", "add", "--detach", join(env.base, "stray"), "HEAD");
  const touched = [];
  const trap = (name) => async () => { touched.push(name); throw new Error(`${name} must not run`); };
  const evidence = { pullFor: trap("pullFor"), openPullsOfMine: trap("openPullsOfMine") };
  const changeHost = { snapshot: trap("snapshot") };
  const result = await runStatus([], ctxOf(env, { changeHost, profile: "branches-only", ...reviewed }, { evidence }));
  assert.deepEqual([result.exit, touched, result.warnings], [0, [], []]);
  assert.deepEqual([result.data.holds_lease.length, result.data.foreign.length], [1, 1]);
});

test("a setup with no change host warns that pull requests are not read and makes no call, and a host without a pull request source warns once", async (t) => {
  const env = makeEnv(t);
  await claim(env, "ABC-1", "feat/abc-one");
  const none = await runStatus([], ctxOf(env, {}, { evidence: pullsOf({ "feat/abc-one": { state: "open", number: 12 } }) }));
  assert.deepEqual([none.exit, none.warnings, none.data.holds_lease[0].pr], [0, [NO_PULL_SOURCE], null]);
  const blind = await runStatus([], ctxOf(env, { changeHost: { snapshot: async () => baseSnapshot() }, ...reviewed }));
  assert.equal(blind.warnings.length, 1);
  assert.match(blind.warnings[0], /pull requests are not read/);
  assert.ok(blind.lines.includes(`warning: ${blind.warnings[0]}`));
  const quiet = makeEnv(t);
  const empty = await runStatus([], ctxOf(quiet, { changeHost: { snapshot: async () => baseSnapshot() } }));
  assert.deepEqual([empty.warnings, empty.lines.length], [[], 1]);
});

test("a host that fails on one pull request is a warning, the row stays, and the others are still read", async (t) => {
  const env = makeEnv(t);
  await claim(env, "ABC-1", "feat/abc-one");
  await claim(env, "ABC-2", "feat/abc-two");
  const evidence = pullsOf({ "feat/abc-one": { state: "open", number: 1 }, "feat/abc-two": { state: "open", number: 2 } });
  const changeHost = { snapshot: async (ref) => { if (ref.number === 1) throw new Error("the host is down"); return baseSnapshot(); } };
  const result = await runStatus([], ctxOf(env, { changeHost, ...reviewed }, { evidence }));
  assert.equal(result.exit, 0);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /ABC-1.*pull request 1.*the host is down/);
  const rows = Object.values(result.data).flat().map((row) => [row.key, row.pr]).sort();
  assert.deepEqual(rows, [["ABC-1", 1], ["ABC-2", 2]]);
});

test("the verdict of a pull request puts the oldest wait first in Needs you", async (t) => {
  const env = makeEnv(t);
  await claim(env, "ABC-1", "feat/abc-one");
  await claim(env, "ABC-2", "feat/abc-two");
  const evidence = pullsOf({ "feat/abc-one": { state: "open", number: 1 }, "feat/abc-two": { state: "open", number: 2 } });
  const since = { 1: "2026-12-01T09:00:00.000Z", 2: "2026-11-30T09:00:00.000Z" };
  const changeHost = { snapshot: async (ref) => ({ ...baseSnapshot(), number: ref.number }) };
  const attention = (snapshot) => ({ verdict: "you", reason: "ci_red", since: since[snapshot.number], needs_you: true, who: [] });
  const result = await runStatus([], ctxOf(env, { changeHost, attention, ...reviewed }, { evidence }));
  assert.deepEqual(result.data.needs_you.map((row) => row.key), ["ABC-2", "ABC-1"]);
});

test("bad usage exits 2 and a folder outside a repository exits 2", async (t) => {
  const env = makeEnv(t);
  const bogus = await runStatus(["--bogus"], ctxOf(env));
  assert.equal(bogus.exit, 2);
  assert.match(bogus.lines.join("\n"), /usage: calmer status \[--json\]/);
  assert.equal((await runStatus(["--json"], ctxOf(env))).exit, 0);
  assert.equal((await runStatus(["extra"], ctxOf(env))).exit, 2);
  const outside = await runStatus([], { output, runtime: env.runtime(undefined, { cwd: env.base }) });
  assert.equal(outside.exit, 2);
  assert.match(outside.lines[0], /not inside the work tree/);
});

test("the command file declares its description, usage and a canary that the dispatcher can probe", () => {
  assert.equal(typeof meta.description, "string");
  assert.match(meta.usage, /^calmer status/);
  assert.ok(Array.isArray(meta.canary.args));
});

test("through the dispatcher, status --json prints the stable envelope with the five groups and exits 0", async (t) => {
  const env = makeEnv(t);
  await claim(env, "ABC-1", "feat/abc-one");
  const printed = [];
  const capture = { line: async () => {}, lines: async () => {}, errorLine: async () => {}, json: async (value) => printed.push(value) };
  const exit = await main(["status", "--json"], { output: capture, loadMasker: async () => null, makeContext: (base) => ({ ...base, runtime: env.runtime() }) });
  assert.equal(exit, 0);
  assert.equal(printed.length, 1);
  assert.deepEqual(Object.keys(printed[0]).sort(), ["data", "errors", "ok", "proto", "warnings"]);
  assert.deepEqual([printed[0].proto, printed[0].ok, printed[0].errors, printed[0].warnings], [1, true, [], [NO_PULL_SOURCE]]);
  assert.deepEqual(Object.keys(printed[0].data), GROUP_KEYS);
  assert.deepEqual(schema(printed[0]), []);
  assert.deepEqual(printed[0].data.holds_lease.map((row) => row.key), ["ABC-1"]);
});
