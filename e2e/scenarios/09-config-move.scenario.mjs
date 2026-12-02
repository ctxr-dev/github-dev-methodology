import assert from "node:assert/strict";
import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { answers, exits, explained, ok, previewId } from "./lib/cli.mjs";
import { homeSnapshot } from "./lib/home.mjs";
import { createWorld } from "./lib/world.mjs";

const SESSION = { CLAUDE_CODE_SESSION_ID: "sess-A" };
const OLD = "github.com/acme/widgets";
const NEW = "github.com/acme/gadgets";
const BRANCH = "feat/ABC-123-x";
const TEMPLATE = '{"mode":"template","template":"calmer/[<type>/][<key>-]<title:max40>"}';

const text = (result) => result.stdout + result.stderr;
const layerPath = (world, id) => join(world.home, "repos", ...id.split("/"), "config.json");
const chainDir = (world, id) => join(world.home, "leases", ...id.split("/"), "ABC-123");
const worktreeDir = (world, id) => join(world.home, "worktrees", ...id.split("/"), "feat-ABC-123-x");
const readLayer = (world, id) => JSON.parse(readFileSync(layerPath(world, id), "utf8"));
const worktreesOf = (world, repo) => world.gitOk(["worktree", "list", "--porcelain"], { cwd: repo.dir });

function configured(t) {
  const world = createWorld(t);
  const repo = world.repo("acme/widgets");
  ok(world.calmer(["init", "--layer", "org", "--answers", answers(["Q3.4", "own"])], { cwd: repo.dir }), "init org");
  ok(world.calmer(["init", "--answers", answers(["Q3.4", "calmer-prefixed"])], { cwd: repo.dir }), "init repo");
  ok(world.calmer(["config", "set", "--scope", "repo", "size.mode", "off"], { cwd: repo.dir }), "a repo override");
  return { world, repo };
}

function renamed(world, repo, id) {
  const slug = id.split("/").slice(1).join("/");
  appendFileSync(world.sandbox.dirs.gitConfig, `[url "${repo.bare}"]\n\tinsteadOf = https://github.com/${slug}.git\n\tinsteadOf = https://github.com/${slug}\n`);
  world.gitOk(["remote", "set-url", "origin", `https://github.com/${slug}.git`], { cwd: repo.dir });
}

function work(world, repo) {
  const result = ok(world.calmer(["work", "ABC-123", "--branch", BRANCH], { cwd: repo.dir, extra: SESSION }), "work");
  assert.equal(/^worktree: (.+)$/m.exec(result.stdout)[1], worktreeDir(world, OLD));
}

function applyMove(world, repo) {
  const planned = ok(world.calmer(["config", "move", OLD, NEW], { cwd: repo.dir }), "config move plan");
  return ok(world.calmer(["config", "move", OLD, NEW, "--apply", previewId(planned)], { cwd: repo.dir }), "config move apply");
}

test("the layer, the lease and the worktree of a renamed repository move to the new name", (t) => {
  const { world, repo } = configured(t);
  const layer = readLayer(world, OLD);
  work(world, repo);
  const chain = readdirSync(chainDir(world, OLD)).sort();
  renamed(world, repo, NEW);
  assert.deepEqual(explained(world, "size.mode", repo.dir), { value: '"warn"', source: "default" });
  const moved = applyMove(world, repo);
  assert.match(moved.stdout, /moved the layer of github\.com\/acme\/widgets to github\.com\/acme\/gadgets/);
  assert.ok(moved.stdout.includes(`moved the worktree ${worktreeDir(world, OLD)} to ${worktreeDir(world, NEW)}`), moved.stdout);
  assert.deepEqual(readLayer(world, NEW), { ...layer, scope: `repo:${NEW}` });
  assert.equal(existsSync(layerPath(world, OLD)), false);
  assert.deepEqual(readdirSync(chainDir(world, NEW)).sort(), chain);
  assert.equal(existsSync(chainDir(world, OLD)), false);
  assert.ok(existsSync(worktreeDir(world, NEW)));
  assert.equal(existsSync(worktreeDir(world, OLD)), false);
  assert.match(worktreesOf(world, repo), new RegExp(`worktree ${worktreeDir(world, NEW)}\\n(?:.*\\n)*?locked calmer key=ABC-123`));
  for (const cwd of [repo.dir, worktreeDir(world, NEW)]) {
    assert.deepEqual(explained(world, "size.mode", cwd), { value: '"off"', source: "repo" });
    assert.deepEqual(explained(world, "naming.branch", cwd), { value: TEMPLATE, source: "repo" });
  }
  const listed = ok(world.calmer(["worktrees", "list"], { cwd: repo.dir }), "worktrees list").stdout;
  assert.ok(listed.includes(`ABC-123 held ${BRANCH} ${worktreeDir(world, NEW)}`), listed);
  world.gh.assertNoCalls();
});

test("the lease chain of a released work item follows its worktree to the new name", (t) => {
  const { world, repo } = configured(t);
  work(world, repo);
  ok(world.calmer(["release", "ABC-123"], { cwd: repo.dir, extra: SESSION }), "release");
  const chain = readdirSync(chainDir(world, OLD)).sort();
  renamed(world, repo, NEW);
  applyMove(world, repo);
  assert.ok(existsSync(worktreeDir(world, NEW)));
  assert.equal(existsSync(worktreeDir(world, OLD)), false);
  assert.deepEqual(existsSync(chainDir(world, NEW)) ? readdirSync(chainDir(world, NEW)).sort() : null, chain);
  assert.equal(existsSync(chainDir(world, OLD)), false);
});

test("a layer with no work moves alone, the old name is silent again and a second move is refused", (t) => {
  const { world, repo } = configured(t);
  const layer = readLayer(world, OLD);
  renamed(world, repo, NEW);
  const moved = applyMove(world, repo);
  assert.match(moved.stdout, /moved the layer of github\.com\/acme\/widgets to github\.com\/acme\/gadgets/);
  assert.doesNotMatch(moved.stdout, /moved the worktree/);
  assert.deepEqual(readLayer(world, NEW), { ...layer, scope: `repo:${NEW}` });
  assert.equal(existsSync(layerPath(world, OLD)), false);
  assert.deepEqual(explained(world, "size.mode", repo.dir), { value: '"off"', source: "repo" });
  assert.deepEqual(explained(world, "naming.branch", repo.dir), { value: TEMPLATE, source: "repo" });
  const before = homeSnapshot(world.home);
  const again = exits(world.calmer(["config", "move", OLD, NEW], { cwd: repo.dir }), 2, "a second move");
  assert.match(text(again), /there is no repository layer for github\.com\/acme\/widgets/);
  assert.deepEqual(homeSnapshot(world.home), before);
  world.gh.assertNoCalls();
});

test("a move onto a name that already has a layer is refused with exit 5 and changes nothing", (t) => {
  const { world, repo } = configured(t);
  const gadgets = world.repo("acme/gadgets");
  ok(world.calmer(["init", "--answers", answers()], { cwd: gadgets.dir }), "init gadgets");
  const before = homeSnapshot(world.home);
  const refused = exits(world.calmer(["config", "move", OLD, NEW], { cwd: repo.dir }), 5, "move onto a configured name");
  assert.match(text(refused), /github\.com\/acme\/gadgets already has a repository layer/);
  assert.deepEqual(homeSnapshot(world.home), before);
  world.gh.assertNoCalls();
});

test("a plain config move writes a preview and moves nothing, and the preview names the apply command", (t) => {
  const { world, repo } = configured(t);
  const layer = readLayer(world, OLD);
  work(world, repo);
  renamed(world, repo, NEW);
  const planned = ok(world.calmer(["config", "move", OLD, NEW], { cwd: repo.dir }), "config move plan");
  assert.match(planned.stdout, /Nothing is moved yet\. After the user agrees, run: calmer config move github\.com\/acme\/widgets github\.com\/acme\/gadgets --apply [0-9a-f]{16}/);
  assert.deepEqual(readLayer(world, OLD), layer);
  assert.equal(existsSync(layerPath(world, NEW)), false);
  assert.ok(existsSync(worktreeDir(world, OLD)));
  assert.equal(existsSync(worktreeDir(world, NEW)), false);
  assert.ok(existsSync(chainDir(world, OLD)));
  world.gh.assertNoCalls();
});
