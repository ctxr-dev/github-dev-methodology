import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { answers, exits, explained, ok } from "../../e2e/scenarios/lib/cli.mjs";
import { createWorld } from "../../e2e/scenarios/lib/world.mjs";

const SESSION = { CLAUDE_CODE_SESSION_ID: "sess-profiles" };
const ISSUE_READS = /issue|WorkItems|pullRequest|PullRequest/;

const leaseKeys = (world) => {
  const dir = join(world.home, "leases");
  const found = [];
  const walk = (path) => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(join(path, entry.name));
      else if (entry.name.endsWith(".json")) found.push(readFileSync(join(path, entry.name), "utf8"));
    }
  };
  try {
    walk(dir);
  } catch {
    return [];
  }
  return found;
};

function tracker(t, { types } = {}) {
  const world = createWorld(t, { handlers: ["e2e-work-items"] });
  const repo = world.repo();
  world.gh.update((current) => {
    current.workItems = { issues: {}, ...(types === undefined ? {} : { types: { acme: types }, labels: { "acme/widgets": ["type:epic"] } }) };
  });
  ok(world.calmer(["init", "--answers", answers(["Q1.1", "flow"])], { cwd: repo.dir }), "init on flow");
  const manifest = join(world.sandbox.root, "plan.json");
  return { world, repo, manifest };
}

const writePlan = (path, items) => writeFileSync(path, JSON.stringify({ plan_id: "profiles", repo: "acme/widgets", items }));
const issuesOf = (world) => world.gh.world().workItems.issues["acme/widgets"];

test("branches-only runs work, status and cleanup with 0 gh calls and doctor makes only the two tool probes", (t) => {
  const world = createWorld(t);
  const repo = world.repo();
  ok(world.calmer(["init", "--answers", answers()], { cwd: repo.dir }), "init");
  assert.deepEqual(explained(world, "profile", repo.dir), { value: '"branches-only"', source: "default" });
  ok(world.calmer(["work", "ABC-1", "--branch", "feat/ABC-1-first"], { cwd: repo.dir, extra: SESSION }), "work");
  ok(world.calmer(["status"], { cwd: repo.dir }), "status");
  const preview = ok(world.calmer(["cleanup"], { cwd: repo.dir }), "cleanup");
  assert.match(preview.stdout, /cleanup/i);
  assert.equal(world.calls().length, 0, JSON.stringify(world.calls()));
  assert.match(world.calmer(["doctor"], { cwd: repo.dir }).stdout, /the tracker is none: no issue is read or written here/);
  const probes = world.calls().map((call) => call.argv.join(" "));
  assert.deepEqual(probes, ["auth token", "--version"]);
});

test("a tracker key on pr-only is stored in the lease and no issue is read", (t) => {
  const world = createWorld(t);
  const repo = world.repo();
  ok(world.calmer(["init", "--answers", answers(["Q1.1", "pr-only"])], { cwd: repo.dir }), "init on pr-only");
  assert.equal(explained(world, "profile", repo.dir).value, '"pr-only"');
  const result = ok(world.calmer(["work", "PROJ2-9", "--branch", "feat/PROJ2-9-login"], { cwd: repo.dir, extra: SESSION }), "work PROJ2-9");
  assert.match(result.stdout, /PROJ2-9/);
  assert.ok(leaseKeys(world).some((text) => text.includes("PROJ2-9")), "the lease holds the key");
  assert.deepEqual(world.calls().filter((call) => ISSUE_READS.test(JSON.stringify(call))), []);
});

test("naming github as the tracker on branches-only is a hint: the key reaches the lease and the branch and no call is made", (t) => {
  const world = createWorld(t);
  const repo = world.repo();
  ok(world.calmer(["init", "--answers", answers(["Q1.4", "github"])], { cwd: repo.dir }), "init with the github hint");
  assert.deepEqual(explained(world, "tracker.kind", repo.dir), { value: '"github"', source: "repo" });
  assert.equal(explained(world, "profile", repo.dir).value, '"branches-only"');
  const result = ok(world.calmer(["work", "#42", "--branch", "feat/42-hint"], { cwd: repo.dir, extra: SESSION }), "work #42");
  assert.match(result.stdout, /42/);
  assert.ok(leaseKeys(world).some((text) => text.includes("42")), "the lease holds the key");
  assert.match(world.gitOk(["branch", "--list", "feat/42-hint"], { cwd: repo.dir }) + world.gitOk(["worktree", "list"], { cwd: repo.dir }), /feat\/42-hint/);
  assert.equal(world.calls().length, 0, JSON.stringify(world.calls()));
});

test("an organization with no native Epic type gets the type:epic label on an epic", (t) => {
  const { world, repo, manifest } = tracker(t, { types: ["Feature", "Task", "Bug"] });
  writePlan(manifest, [{ key: "E1", title: "Launch epic", type: "Epic" }, { key: "T1", title: "Build it", parent: "E1" }]);
  ok(world.calmerGh(["plan", "sync", manifest], { cwd: repo.dir }), "plan sync");
  const epic = issuesOf(world).find((issue) => issue.title === "Launch epic");
  assert.deepEqual(epic.labelIds, ["L_type:epic"]);
  assert.equal(epic.typeId, null);
});

test("the 91st child of an epic fails validation and names the successor epic with Relates-to", (t) => {
  const { world, repo, manifest } = tracker(t);
  writePlan(manifest, [{ key: "E1", title: "Big epic", type: "Epic" }, { key: "T1", title: "First child", parent: "E1" }]);
  ok(world.calmerGh(["plan", "sync", manifest], { cwd: repo.dir }), "plan sync");
  const [epic, first] = issuesOf(world);
  assert.equal(first.parentId, epic.id);
  world.gh.update((current) => {
    const issues = current.workItems.issues["acme/widgets"];
    for (let number = 3; number <= 91; number += 1) issues.push({ ...first, id: `${first.id}-${number}`, number, url: first.url.replace(/\d+$/, String(number)), title: `Child ${number}`, state: number % 2 === 0 ? "CLOSED" : "OPEN", blockedBy: [] });
  });
  assert.equal(issuesOf(world).filter((issue) => issue.parentId === epic.id).length, 90);
  const failed = exits(world.calmerGh(["validate", "tree", String(epic.number)], { cwd: repo.dir }), 1, "validate tree with 90 children");
  assert.match(failed.stdout + failed.stderr, /successor epic with Relates-to/);
});

test("after a profile switch old trees are listed and only touched issues are checked", (t) => {
  const { world, repo, manifest } = tracker(t);
  writePlan(manifest, [{ key: "E1", title: "Old epic", type: "Epic" }, { key: "T1", title: "Old task", parent: "E1" }]);
  ok(world.calmerGh(["plan", "sync", manifest], { cwd: repo.dir }), "plan sync on flow");
  ok(world.calmer(["init", "--answers", answers(["Q1.1", "scrum"])], { cwd: repo.dir }), "switch to scrum");
  assert.equal(explained(world, "profile", repo.dir).value, '"scrum"');
  const checked = ok(world.calmerGh(["validate", "issues", "--since", "2999-01-01"], { cwd: repo.dir }), "validate issues after the switch");
  assert.match(checked.stdout, /legacy tree #1: 2 issues were not checked/);
  assert.match(checked.stdout, /0 issues checked/);
  const touched = world.calmerGh(["validate", "issues", "--since", "2999-01-01", "--touched", "2"], { cwd: repo.dir });
  assert.match(touched.stdout, /1 issues checked/);
  assert.match(touched.stdout, /legacy tree #1: 1 issues were not checked/);
});
