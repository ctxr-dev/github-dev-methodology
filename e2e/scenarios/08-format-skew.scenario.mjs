import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { answers, exits, explained, ok, previewId } from "./lib/cli.mjs";
import { homeSnapshot, renamedKey, skewVersion } from "./lib/home.mjs";
import { createWorld } from "./lib/world.mjs";

const SESSION = { CLAUDE_CODE_SESSION_ID: "sess-A" };
const NEWER_FILE = /was written with on-disk v3; this calmer reads v2, so update calmer/;
const NEWER_DRIFT = /The saved check results come from a newer Calmer\. Update Calmer\./;
const FILES = {
  global: ["config.json"],
  org: ["orgs", "github.com", "acme", "config.json"],
  repo: ["repos", "github.com", "acme", "widgets", "config.json"],
  lease: ["leases", "github.com", "acme", "widgets", "ABC-123", "2.json"],
  drift: ["state", "drift.json"],
  switch: ["state", "switch.json"],
};

const fileOf = (world, name) => join(world.home, ...FILES[name]);
const text = (result) => result.stdout + result.stderr;

function installed(t) {
  const world = createWorld(t);
  const repo = world.repo("acme/widgets");
  ok(world.calmer(["init", "--layer", "global", "--answers", answers(["Q3.4", "own"])], { cwd: repo.dir }), "init global");
  ok(world.calmer(["init", "--layer", "org", "--answers", answers(["Q3.4", "calmer"])], { cwd: repo.dir }), "init org");
  ok(world.calmer(["init", "--answers", answers()], { cwd: repo.dir }), "init repo");
  return { world, repo };
}

function working(t) {
  const { world, repo } = installed(t);
  ok(world.calmer(["work", "ABC-123", "--branch", "feat/ABC-123-x"], { cwd: repo.dir, extra: SESSION }), "work");
  ok(world.calmer(["drift", "check"], { cwd: repo.dir }), "drift check");
  return { world, repo };
}

function refusedWhenNewer({ world, repo, name, commands, message = NEWER_FILE }) {
  const file = fileOf(world, name);
  const original = skewVersion(file, 3);
  const before = homeSnapshot(world.home);
  for (const command of commands) {
    const label = `calmer ${command.slice(0, 2).join(" ")} with the ${name} file at v3`;
    const result = exits(world.calmer(command, { cwd: repo.dir, extra: SESSION }), 6, label);
    assert.match(text(result), message, label);
    if (message === NEWER_FILE) assert.ok(text(result).includes(file), `${label} does not name ${file}`);
    assert.deepEqual(homeSnapshot(world.home), before, `${label} changed the home folder`);
  }
  writeFileSync(file, original);
}

const settingOf = (scope) => (scope === "repo" ? ["init", "--answers", answers()] : ["init", "--layer", scope, "--answers", answers(["Q3.4", "own"])]);
const layerReaders = (scope) => [["config", "explain", "naming.branch"], ["config", "set", "--scope", scope, "size.mode", "off"], settingOf(scope)];

function hookCall(world, repo, client, command) {
  const payload = JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command }, cwd: repo.dir, session_id: "s-skew" });
  return world.run("sh", [world.product.launcher, "--client", client, "--event", "pre"], { cwd: repo.dir, input: payload });
}

test("a layer written by a newer calmer is refused by every command that reads it with exit 6, and is never rewritten", (t) => {
  const { world, repo } = installed(t);
  const baseline = homeSnapshot(world.home);
  const effective = explained(world, "naming.branch", repo.dir);
  for (const scope of ["global", "org", "repo"]) {
    refusedWhenNewer({ world, repo, name: scope, commands: layerReaders(scope) });
    assert.deepEqual(homeSnapshot(world.home), baseline, `the ${scope} layer is back as it was`);
  }
  assert.deepEqual(explained(world, "naming.branch", repo.dir), effective);
});

test("under open work a newer layer, lease record and drift state are refused the same way and kept", (t) => {
  const { world, repo } = working(t);
  const baseline = homeSnapshot(world.home);
  const workReaders = [["status"], ["cleanup"]];
  refusedWhenNewer({ world, repo, name: "repo", commands: workReaders });
  refusedWhenNewer({ world, repo, name: "lease", commands: [["worktrees", "list"], ...workReaders, ["work", "ABC-123", "--branch", "feat/ABC-123-x"], ["release", "ABC-123"]] });
  refusedWhenNewer({ world, repo, name: "drift", commands: [["drift"], ["drift", "check"]], message: NEWER_DRIFT });
  assert.deepEqual(homeSnapshot(world.home), baseline);
  assert.match(ok(world.calmer(["worktrees", "list"], { cwd: repo.dir }), "worktrees list").stdout, /ABC-123 held feat\/ABC-123-x/);
});

test("a layer with an older v is refused without guessing, and the file stays as it is", (t) => {
  const { world, repo } = installed(t);
  const file = fileOf(world, "repo");
  const original = skewVersion(file, 1);
  const before = homeSnapshot(world.home);
  for (const command of [["config", "explain", "naming.branch"], ["init", "--answers", answers()]]) {
    const result = world.calmer(command, { cwd: repo.dir });
    assert.notEqual(result.status, 0, text(result));
    assert.match(text(result), /v must be 2/);
    assert.deepEqual(homeSnapshot(world.home), before, `calmer ${command[0]} changed the home folder`);
  }
  writeFileSync(file, original);
  ok(world.calmer(["config", "explain", "naming.branch"], { cwd: repo.dir }), "explain after the file is back");
});

test("a malformed layer is moved aside whole and reported, and the next run reads the defaults", (t) => {
  const { world, repo } = installed(t);
  const file = fileOf(world, "global");
  writeFileSync(file, "{not json");
  const before = homeSnapshot(world.home);
  const result = exits(world.calmer(["config", "explain", "naming.branch"], { cwd: repo.dir }), 1, "explain with a malformed layer");
  const moved = readdirSync(world.home).filter((name) => name.startsWith("config.json.corrupt-"));
  assert.equal(moved.length, 1, moved.join(", "));
  assert.ok(text(result).includes(join(world.home, moved[0])), text(result));
  assert.equal(existsSync(file), false);
  assert.deepEqual(homeSnapshot(world.home), renamedKey(before, "config.json", moved[0]));
  assert.equal(readFileSync(join(world.home, moved[0]), "utf8"), "{not json");
  assert.equal(explained(world, "naming.branch", repo.dir).source, "org");
});

test("a guard switch of a newer calmer does not switch the guard off, and the hook leaves the file alone", (t) => {
  const { world, repo } = installed(t);
  const file = fileOf(world, "switch");
  const until = new Date(Date.now() + 3_600_000).toISOString();
  const merge = (client) => hookCall(world, repo, client, "gh pr merge 5 --squash");
  assert.match(merge("claude").stdout, /"permissionDecision":"ask"/);
  writeFileSync(file, JSON.stringify({ v: 2, guard: { until } }));
  assert.equal(merge("claude").stdout, "");
  const newer = JSON.stringify({ v: 3, guard: { until } });
  writeFileSync(file, newer);
  assert.match(merge("claude").stdout, /"permissionDecision":"ask"/);
  assert.match(merge("codex").stdout, /"permissionDecision":"deny"/);
  assert.equal(readFileSync(file, "utf8"), newer);
});

test("a stored preview of a newer calmer is refused as a newer file with exit 6, and is kept", (t) => {
  const { world, repo } = installed(t);
  const preview = world.calmer(["config", "set", "--scope", "org", "size.mode", "block"], { cwd: repo.dir });
  assert.equal(preview.status, 4, text(preview));
  const id = previewId(preview);
  skewVersion(join(world.home, "previews", `${id}.json`), 3);
  const before = homeSnapshot(world.home);
  const result = exits(world.calmer(["config", "set", "--apply", id], { cwd: repo.dir }), 6, "apply a preview at v3");
  assert.match(text(result), NEWER_FILE);
  assert.deepEqual(homeSnapshot(world.home), before);
});
