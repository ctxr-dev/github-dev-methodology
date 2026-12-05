import assert from "node:assert/strict";
import { test } from "node:test";
import { baseSnapshot, POLICY, REVIEWERS } from "../outcomes/lib/world.mjs";
import { git, makeEnv } from "../worktrees/lib/env.mjs";
import { load } from "./lib/paths.mjs";

const { run: runStatus } = await load("commands/status.mjs");
const { run: runWork } = await load("commands/work.mjs");
const { NO_PULL_SOURCE } = await load("core/status/services.mjs");

const output = { line: async () => {}, lines: async () => {}, errorLine: async () => {}, json: async () => {} };
const reviewed = { reviewers: { dana: REVIEWERS.dana }, policy: POLICY };
const ctxOf = (env, extra = {}, runtimeExtra = {}) => ({ output, runtime: env.runtime(undefined, runtimeExtra), ...extra });

async function claimed(env) {
  const worked = await runWork(["ABC-1", "--branch", "feat/abc-one"], { output, runtime: env.runtime() });
  assert.equal(worked.exit, 0, worked.lines?.join("\n"));
  return git(worked.data.lease.path ?? env.repo, "rev-parse", "HEAD");
}

test("with no evidence source the pull request of a branch is looked up through the change host, with the worktree tip", async (t) => {
  const env = makeEnv(t);
  const tip = await claimed(env);
  const looked = [];
  const read = [];
  const changeHost = {
    pullFor: async (query) => { looked.push(query); return { state: "open", number: 12 }; },
    snapshot: async (ref) => { read.push(ref.id); return baseSnapshot(); },
  };
  const result = await runStatus([], ctxOf(env, { changeHost, ...reviewed }));
  assert.equal(result.exit, 0, result.lines.join("\n"));
  assert.deepEqual(looked, [{ branch: "feat/abc-one", tip }]);
  assert.deepEqual(read, ["github.com/acme/widgets#12"]);
  assert.deepEqual(result.data.holds_lease.concat(result.data.needs_you, result.data.waiting, result.data.done).map((row) => row.pr), [12]);
  assert.equal(result.warnings.includes(NO_PULL_SOURCE), false);
});

test("the lookup keeps its change host as the receiver", async (t) => {
  const env = makeEnv(t);
  await claimed(env);
  const changeHost = { pulls: { "feat/abc-one": { state: "merged", number: 31 } }, pullFor(query) { return this.pulls[query.branch] ?? null; }, snapshot: async () => baseSnapshot() };
  const result = await runStatus([], ctxOf(env, { changeHost, ...reviewed }));
  assert.deepEqual(result.data.done.map((row) => [row.pr, row.reason]), [[31, "merged"]]);
});

test("an evidence source given by the runtime wins over the lookup of the change host", async (t) => {
  const env = makeEnv(t);
  await claimed(env);
  const touched = [];
  const evidence = { pullFor: async () => { touched.push("evidence"); return { state: "open", number: 12 }; } };
  const changeHost = { pullFor: async () => { touched.push("changeHost"); return { state: "open", number: 99 }; }, snapshot: async () => baseSnapshot() };
  await runStatus([], ctxOf(env, { changeHost, ...reviewed }, { evidence }));
  assert.deepEqual(touched, ["evidence"]);
});

test("a change host without a lookup and no evidence source still says that pull requests are not read", async (t) => {
  const env = makeEnv(t);
  await claimed(env);
  const result = await runStatus([], ctxOf(env, { changeHost: { snapshot: async () => baseSnapshot() }, ...reviewed }));
  assert.deepEqual(result.warnings, [NO_PULL_SOURCE]);
});

test("the profile branches-only never calls the lookup of the change host", async (t) => {
  const env = makeEnv(t);
  await claimed(env);
  const touched = [];
  const changeHost = { pullFor: async () => { touched.push("pullFor"); return null; }, snapshot: async () => { touched.push("snapshot"); return baseSnapshot(); } };
  const result = await runStatus([], ctxOf(env, { changeHost, profile: "branches-only", ...reviewed }));
  assert.deepEqual([result.exit, touched, result.warnings], [0, [], []]);
});

const OFF_HERE = "GitHub features are off here: this project is on git.example.com";

test("a profile that opens pull requests but has no change host warns that pull requests are not read", async (t) => {
  const env = makeEnv(t);
  await claimed(env);
  const result = await runStatus([], ctxOf(env, { profile: "solo", changeHost: null }));
  assert.deepEqual(result.warnings, [NO_PULL_SOURCE]);
  assert.ok(result.lines.includes(`warning: ${NO_PULL_SOURCE}`));
});

test("a project on a host without GitHub features says so once and does not also say that pull requests are unread", async (t) => {
  const env = makeEnv(t);
  await claimed(env);
  const result = await runStatus([], ctxOf(env, { profile: "solo", changeHost: null, providerOff: OFF_HERE }));
  assert.deepEqual(result.warnings, [OFF_HERE]);
  assert.ok(result.lines.includes(`warning: ${OFF_HERE}`));
});

test("the off-here sentence prints with no lease at all, and a project with GitHub features prints none", async (t) => {
  const env = makeEnv(t);
  const off = await runStatus([], ctxOf(env, { profile: "solo", providerOff: OFF_HERE }));
  assert.deepEqual(off.warnings, [OFF_HERE]);
  const on = await runStatus([], ctxOf(env, { profile: "solo", providerOff: null }));
  assert.deepEqual(on.warnings, []);
});

test("a warning that carries control characters from the host is printed escaped and never raw", async (t) => {
  const env = makeEnv(t);
  await claimed(env);
  const evidence = { pullFor: async () => { throw new Error("gone\u001b[2J\nforged: line"); } };
  const result = await runStatus([], ctxOf(env, { profile: "solo", changeHost: { snapshot: async () => baseSnapshot() }, ...reviewed }, { evidence }));
  for (const line of result.lines) assert.equal(/[\u0000-\u001f\u007f]/.test(line), false, JSON.stringify(line));
  assert.ok(result.lines.some((line) => line.startsWith("warning: ") && line.includes("\\u001b")));
});
