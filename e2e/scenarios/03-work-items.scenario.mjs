import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { answers, exits, ok } from "./lib/cli.mjs";
import { createWorld } from "./lib/world.mjs";

const PLAN = {
  plan_id: "launch",
  repo: "acme/widgets",
  items: [
    { key: "E1", title: "Launch epic", type: "Epic" },
    { key: "T1", title: "Build the login", parent: "E1" },
    { key: "T2", title: "Ship the login", parent: "E1", blocked_by: ["T1"] },
  ],
};

const writes = (world) => world.calls().filter((entry) => entry.graphql?.type === "mutation");
const created = (world) => writes(world).filter((entry) => entry.graphql.operation === "CreateIssue");

function tracker(t) {
  const world = createWorld(t, { handlers: ["e2e-work-items"] });
  const repo = world.repo();
  ok(world.calmer(["init", "--answers", answers(["Q1.1", "flow"])], { cwd: repo.dir }), "init with the task tree");
  const folder = join(world.sandbox.root, "plan");
  mkdirSync(folder, { recursive: true });
  const manifest = join(folder, "plan.json");
  writeFileSync(manifest, JSON.stringify(PLAN));
  return { world, repo, manifest };
}

test("plan sync previews with a dry run, creates the tree once and creates nothing on the second run", (t) => {
  const { world, repo, manifest } = tracker(t);
  const dry = ok(world.calmerGh(["plan", "sync", manifest, "--dry-run"], { cwd: repo.dir }), "dry run");
  assert.match(dry.stdout, /would create E1/);
  assert.match(dry.stdout, /nothing was written/);
  assert.equal(created(world).length, 0);
  const first = ok(world.calmerGh(["plan", "sync", manifest], { cwd: repo.dir }), "plan sync");
  assert.match(first.stdout, /plan launch: 3 created, 0 adopted, 0 unchanged/);
  assert.equal(created(world).length, 3);
  assert.ok(existsSync(join(world.home, "repos", "github.com", "acme", "widgets", "plan-ledger", "launch.json")));
  const again = ok(world.calmerGh(["plan", "sync", manifest], { cwd: repo.dir }), "plan sync again");
  assert.match(again.stdout, /plan launch: 0 created/);
  assert.equal(created(world).length, 3);
});

test("validate reads the tree back and names the blocker above a task", (t) => {
  const { world, repo, manifest } = tracker(t);
  ok(world.calmerGh(["plan", "sync", manifest], { cwd: repo.dir }), "plan sync");
  const down = ok(world.calmerGh(["validate", "tree", "1"], { cwd: repo.dir }), "validate tree");
  assert.match(down.stdout, /validate tree: ok/);
  const up = ok(world.calmerGh(["validate", "tree", "3", "--up"], { cwd: repo.dir }), "validate tree --up");
  assert.match(up.stdout, /#3 <- #1/);
  assert.match(up.stdout, /#3 is blocked by open #2/);
  const issues = world.calmerGh(["validate", "issues"], { cwd: repo.dir });
  assert.match(issues.stdout, /3 issues checked/);
});

test("a claim of an issue with an open blocker is refused and names the blocker; its blocker and a human claim go through", (t) => {
  const { world, repo, manifest } = tracker(t);
  ok(world.calmerGh(["plan", "sync", manifest], { cwd: repo.dir }), "plan sync");
  const refused = world.claim(3, { cwd: repo.dir });
  assert.deepEqual([refused.ok, refused.refused, refused.blockers], [false, "blocked", [2]]);
  assert.match(refused.lines[0], /claim refused: #3 is blocked by open #2/);
  const assigned = () => world.gh.world().workItems.issues["acme/widgets"].find((issue) => issue.number === 3).assignees ?? [];
  assert.deepEqual(assigned(), []);
  const free = world.claim(2, { cwd: repo.dir });
  assert.equal(free.ok, true);
  assert.match(free.lines.at(-1), /claimed #2 for fake-user/);
  const human = world.claim(3, { cwd: repo.dir, actor: "human" });
  assert.equal(human.ok, true);
  assert.match(human.lines[0], /advisory: #3 is blocked by open #2/);
  assert.deepEqual(assigned(), ["fake-user"]);
  exits(world.calmerGh(["plan", "sync", join(world.sandbox.root, "missing.json")], { cwd: repo.dir }), 1, "a missing manifest");
});

test("a claim reports who held the issue and the stop option refuses another holder before any write", (t) => {
  const { world, repo, manifest } = tracker(t);
  ok(world.calmerGh(["plan", "sync", manifest], { cwd: repo.dir }), "plan sync");
  world.gh.update((current) => {
    current.workItems.issues["acme/widgets"].find((issue) => issue.number === 2).assignees = ["maria"];
  });
  const assigned = () => world.gh.world().workItems.issues["acme/widgets"].find((issue) => issue.number === 2).assignees;
  const assignWrites = () => world.calls().filter((entry) => entry.method === "POST" && /\/issues\/2\/assignees$/.test(entry.path ?? ""));
  const held = world.claim(2, { cwd: repo.dir, stopIfHeld: true });
  assert.deepEqual([held.ok, held.refused, held.assignees, held.holders], [false, "held", ["maria"], ["maria"]]);
  assert.match(held.lines[0], /claim refused: #2 is already assigned to maria/);
  assert.deepEqual(assigned(), ["maria"]);
  assert.equal(assignWrites().length, 0);
  const shared = world.claim(2, { cwd: repo.dir });
  assert.deepEqual([shared.ok, shared.assignees, shared.holders], [true, ["maria"], ["maria"]]);
  assert.deepEqual(assigned(), ["maria", "fake-user"]);
  assert.equal(assignWrites().length, 1);
});
