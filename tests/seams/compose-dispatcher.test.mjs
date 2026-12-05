import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { dirname } from "node:path";
import { test } from "node:test";
import { composeWorld, layerOf } from "./lib/compose-world.mjs";

const NO_CHANGE_HOST = /no change host/;
const TOOL_READ = /^(--version|auth token|[a-z]+( [a-z]+)? --help)$/;
const snapshotCalls = (fake) => fake.calls().filter((call) => call.graphql?.operation === "Snapshot");
const jsonOf = (text) => JSON.parse(text.trim().split("\n").at(-1));

test("calmer pr check 5 through the dispatcher reaches a real change host: the fake gh records the Snapshot call", async (t) => {
  const w = composeWorld(t);
  const run = await w.inProcess(["pr", "check", "5", "--json"]);
  const calls = snapshotCalls(w.fake);
  assert.equal(calls.length, 1, run.out + run.err);
  assert.deepEqual(calls[0].graphql.variables, { owner: "acme", name: "widgets", number: 5 });
  assert.doesNotMatch(run.out + run.err, NO_CHANGE_HOST);
});

test("calmer merge 5 through the dispatcher reaches a real change host: the fake gh records the Snapshot call", async (t) => {
  const w = composeWorld(t);
  const run = await w.inProcess(["merge", "5", "--json"]);
  assert.equal(snapshotCalls(w.fake).length, 1, run.out + run.err);
  assert.doesNotMatch(run.out + run.err, NO_CHANGE_HOST);
});

test("on a repository that is not set up the same commands say there is no change host and the fake gh sees nothing", async (t) => {
  const w = composeWorld(t, { layer: null });
  const merged = await w.inProcess(["merge", "5"]);
  assert.equal(merged.exit, 0);
  assert.match(merged.out, NO_CHANGE_HOST);
  assert.match((await w.inProcess(["pr", "check", "5"])).out, NO_CHANGE_HOST);
  w.fake.assertNoCalls();
});

test("on a pr-only profile the pull request commands have a change host and the work commands have no tracker", async (t) => {
  const w = composeWorld(t, { layer: layerOf({ profile: "pr-only" }) });
  await w.inProcess(["pr", "check", "5", "--json"]);
  assert.equal(snapshotCalls(w.fake).length, 1);
  const validated = await w.inProcess(["validate", "issues"]);
  assert.equal(validated.exit, 2);
  assert.match(validated.out + validated.err, /needs the GitHub tracker/);
});

test("commands that read no key of the layer run on a corrupt layer and leave it alone", async (t) => {
  const w = composeWorld(t, { layerText: "{ not json" });
  const repaired = await w.inProcess(["worktrees", "repair"]);
  assert.equal(repaired.exit, 0, repaired.out + repaired.err);
  assert.match(repaired.out, /nothing to repair/);
  assert.deepEqual(readdirSync(dirname(w.layerPath)), ["config.json"]);
});

test("worktrees list needs the provider for my remote-only pull requests, so a corrupt layer is named in an alert and the table still prints", async (t) => {
  const w = composeWorld(t, { layerText: "{ not json" });
  const listed = await w.inProcess(["worktrees", "list"]);
  assert.equal(listed.exit, 0, listed.out + listed.err);
  assert.match(listed.out, /leased worktrees/);
  assert.match(listed.out, /alert: remote-only pull requests of mine could not be listed: .*is not valid JSON and was moved to/);
});

test("a command that checks a work key reads naming.key_pattern and names a corrupt layer", async (t) => {
  const w = composeWorld(t, { layerText: "{ not json" });
  const run = await w.inProcess(["adopt", "42"]);
  assert.equal(run.exit, 1);
  assert.match(run.out + run.err, /is not valid JSON and was moved to/);
});

test("a command that needs the provider names a corrupt layer instead of acting as if it were not there", async (t) => {
  const w = composeWorld(t, { layerText: "{ not json" });
  const run = await w.inProcess(["merge", "5"]);
  assert.equal(run.exit, 1);
  assert.match(run.out + run.err, /is not valid JSON and was moved to/);
  w.fake.assertNoCalls();
});

test("started as a program, calmer --help answers in a folder that is no repository, with no gh on the path and no Calmer home", (t) => {
  const w = composeWorld(t, { configured: false });
  const run = w.asProcess(["--help"], { cwd: w.plain });
  assert.equal(run.exit, 0, run.err);
  assert.match(run.out, /^usage: calmer <command>/);
  assert.equal(w.fake.calls().length, 0);
});

test("started as a program, calmer config explain answers in a folder that is no repository, with no gh on the path and no network", (t) => {
  const w = composeWorld(t);
  const run = w.asProcess(["config", "explain", "tracker.kind", "--json"], { cwd: w.plain });
  assert.equal(run.exit, 0, run.err);
  assert.deepEqual(jsonOf(run.out).data, { key: "tracker.kind", value: "none", source: "default" });
  assert.equal(w.fake.calls().length, 0);
});

test("started as a program, a command that needs the change host gets one: calmer merge 5 and calmer pr check 5 name the pull request, not a missing host", (t) => {
  const w = composeWorld(t);
  for (const argv of [["merge", "5", "--json"], ["pr", "check", "5", "--json"]]) {
    const run = w.asProcess(argv);
    assert.equal(run.exit, 1, run.out + run.err);
    assert.match(jsonOf(run.out).errors[0].message, /the pull request could not be read/);
    assert.doesNotMatch(run.out + run.err, NO_CHANGE_HOST);
  }
});

test("started as a program, a repository that is not set up is silent: no change host and no call", (t) => {
  const w = composeWorld(t, { layer: null });
  const run = w.asProcess(["merge", "5"]);
  assert.equal(run.exit, 0, run.err);
  assert.match(run.out, NO_CHANGE_HOST);
  assert.equal(w.fake.calls().length, 0);
});

test("started as a program, on branches-only status and drift make no gh call, and doctor and drift check make no call that reaches GitHub", (t) => {
  const w = composeWorld(t, { layer: layerOf({ profile: "branches-only" }) });
  const status = w.asProcess(["status"]);
  const listed = w.asProcess(["drift"]);
  assert.deepEqual([status.exit, listed.exit], [0, 0], status.out + status.err + listed.out + listed.err);
  assert.match(status.out, /nothing needs anyone/);
  w.fake.assertNoCalls();
  const checked = w.asProcess(["drift", "check"]);
  const doctor = w.asProcess(["doctor"]);
  assert.match(checked.out, /Calmer checked \d+ things/);
  assert.match(doctor.out, /is on a local disk/);
  const reachingGithub = w.fake.calls().map((call) => call.argv.join(" ")).filter((line) => !TOOL_READ.test(line));
  assert.deepEqual(reachingGithub, []);
});

test("started as a program, an unknown command and a missing home still answer with the dispatcher's own exit codes", (t) => {
  const w = composeWorld(t, { configured: false });
  assert.equal(w.asProcess(["bogus"], { cwd: w.plain }).exit, 2);
  const run = w.asProcess(["merge", "5"]);
  assert.match(run.out + run.err, NO_CHANGE_HOST);
});
