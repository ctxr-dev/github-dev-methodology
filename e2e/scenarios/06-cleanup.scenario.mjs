import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { exits, ok, previewId } from "./lib/cli.mjs";
import { SESSIONS, activated, branchExists, claim, commitIn, mergedHeld, pinsOf, readChain, registered } from "./lib/worktree-kit.mjs";

const SESSION_A = SESSIONS.claude("sess-A");
const SESSION_B = SESSIONS.omp("omp-B");
const IGNORING = { "README.md": "hello\n", ".gitignore": "node_modules\n.env\n" };
const ENV_TEXT = "DEBUG=1\n";
const exact = (text) => text.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
const foreignTable = (stdout) => stdout.slice(stdout.indexOf("foreign worktrees:")).split("\n").filter((line) => line !== "" && !line.startsWith("alert:"));

const preview = (world, repo) => ok(world.calmer(["cleanup"], { cwd: repo.dir, extra: SESSION_A }), "cleanup preview");
const apply = (world, repo, id, session = SESSION_A) => world.calmer(["cleanup", "--apply", id], { cwd: repo.dir, extra: session });
const pruned = (world, repo) => ok(apply(world, repo, previewId(preview(world, repo))), "cleanup apply");
const listed = (world, repo) => ok(world.calmer(["worktrees", "list"], { cwd: repo.dir, extra: SESSION_A }), "worktrees list").stdout;

function addIgnoredFiles(tree) {
  mkdirSync(join(tree, "node_modules", "pkg"), { recursive: true });
  writeFileSync(join(tree, "node_modules", "pkg", "index.js"), "x".repeat(3000));
  writeFileSync(join(tree, ".env"), ENV_TEXT);
}

function addForeignWorktrees(world, repo) {
  const claudeTree = join(repo.dir, ".claude", "worktrees", "agent-1");
  const ompTree = join(world.account, ".omp", "wt", "job-7");
  const otherTree = join(world.sandbox.root, "elsewhere", "side");
  const codexFolder = join(world.env.CODEX_HOME, "worktrees", "abc123");
  world.gitOk(["worktree", "add", "-q", "-b", "claude/agent-1", claudeTree, "origin/main"], { cwd: repo.dir });
  world.gitOk(["worktree", "add", "-q", "-b", "omp/job-7", ompTree, "origin/main"], { cwd: repo.dir });
  world.gitOk(["worktree", "add", "-q", "-b", "side/work", otherTree, "origin/main"], { cwd: repo.dir });
  mkdirSync(codexFolder, { recursive: true });
  writeFileSync(join(codexFolder, "notes.txt"), "codex\n");
  commitIn(world, claudeTree, { file: "agent.txt", message: "feat: agent" });
  world.gitOk(["merge", "-q", "--ff-only", "claude/agent-1"], { cwd: repo.dir });
  world.gitOk(["push", "-q", "origin", "main"], { cwd: repo.dir });
  return { claudeTree, ompTree, otherTree, codexFolder };
}

test("ignored files do not keep a prune: the preview lists them by folder and size, nothing goes before the apply, and the apply removes the worktree after its pin", (t) => {
  const { world, repo } = activated(t, { files: IGNORING });
  const key = "CLEAN-1";
  const branch = "feat/CLEAN-1-api";
  const { tree, tip } = mergedHeld(world, repo, { key, branch, session: SESSION_A });
  addIgnoredFiles(tree);
  const shown = preview(world, repo);
  assert.match(shown.stdout, /^cleanup preview:$/m);
  const row = shown.stdout.split("\n").find((line) => line.includes(tree));
  assert.match(row, new RegExp(`${exact(branch)} ${exact(tree)} merge-tree \\d+ bytes dirty 0 unpushed 0 lease held@2 ignored \\.env ${ENV_TEXT.length} bytes, node_modules \\d+ bytes$`));
  assert.match(shown.stdout, /^reclaimable: \d+ bytes$/m);
  assert.match(shown.stdout, /^to apply: ask the user, then run calmer cleanup --apply [0-9a-f]{16}; the client asks a second time$/m);
  assert.ok(shown.stdout.includes(`remove ${tree}; delete branch ${branch}`), shown.stdout);
  assert.equal(registered(world, repo.dir).length, 2);
  assert.deepEqual([branchExists(world, repo.dir, branch), pinsOf(world, repo.dir, branch).length, readChain(world, key).head.state], [true, 0, "held"]);
  assert.equal(readFileSync(join(tree, ".env"), "utf8"), ENV_TEXT);
  const applied = ok(apply(world, repo, previewId(shown)), "cleanup apply");
  const [pin] = pinsOf(world, repo.dir, branch);
  assert.equal(pin.sha, tip);
  assert.ok(applied.stdout.includes(`removed ${tree} (pin ${pin.ref})`), applied.stdout);
  assert.deepEqual([existsSync(tree), branchExists(world, repo.dir, branch), registered(world, repo.dir).length], [false, false, 1]);
  assert.deepEqual(readChain(world, key).states, ["1:creating", "2:held", "3:pruning", "4:released"]);
  assert.equal(world.gitOk(["show", `${pin.ref}:${key}.txt`], { cwd: repo.dir }), "work");
});

test("only merged, clean, Calmer-locked worktrees are candidates: a squash-merged one goes with a pin, and unmerged, dirty and foreign worktrees stay with the reason", (t) => {
  const { world, repo } = activated(t, { files: IGNORING });
  const foreign = addForeignWorktrees(world, repo);
  const squashed = mergedHeld(world, repo, { key: "CLEAN-2", branch: "feat/CLEAN-2-squash", session: SESSION_A, squash: true });
  const unmerged = claim(world, repo, { key: "CLEAN-3", branch: "feat/CLEAN-3-open", session: SESSION_A });
  commitIn(world, unmerged, { file: "open.txt", message: "feat: open" });
  const dirty = mergedHeld(world, repo, { key: "CLEAN-4", branch: "feat/CLEAN-4-dirty", session: SESSION_A }).tree;
  writeFileSync(join(dirty, "scratch.txt"), "scratch\n");
  const tableBefore = foreignTable(listed(world, repo));
  assert.equal(tableBefore.length, 5, tableBefore.join("\n"));
  assert.match(tableBefore.join("\n"), new RegExp(`  claude ${exact(foreign.claudeTree)} \\d+ bytes`));
  assert.match(tableBefore.join("\n"), new RegExp(`  omp ${exact(foreign.ompTree)} \\d+ bytes`));
  assert.match(tableBefore.join("\n"), new RegExp(`  other ${exact(foreign.otherTree)} \\d+ bytes`));
  assert.match(tableBefore.join("\n"), new RegExp(`  codex \\(not registered\\) ${exact(foreign.codexFolder)} \\d+ bytes`));
  const shown = preview(world, repo);
  const candidates = shown.stdout.split("\n").filter((line) => /merge-tree|\spr\s/.test(line) && line.includes("bytes dirty"));
  assert.equal(candidates.length, 1, shown.stdout);
  assert.ok(candidates[0].includes(squashed.tree));
  for (const [path, reason] of [[unmerged, "not merged: its content is not in origin/main"], [dirty, "dirty: 1 files"], [foreign.claudeTree, "it does not carry the calmer lock reason"], [foreign.ompTree, "it does not carry the calmer lock reason"], [foreign.otherTree, "it does not carry the calmer lock reason"]]) {
    assert.ok(shown.stdout.includes(`kept ${path}: ${reason}`), `${path}: ${reason}\n${shown.stdout}`);
  }
  const applied = ok(apply(world, repo, previewId(shown)), "cleanup apply");
  const [pin] = pinsOf(world, repo.dir, "feat/CLEAN-2-squash");
  assert.equal(pin.sha, squashed.tip);
  assert.ok(applied.stdout.includes(`removed ${squashed.tree} (pin ${pin.ref})`), applied.stdout);
  assert.equal(branchExists(world, repo.dir, "feat/CLEAN-2-squash"), false);
  for (const path of [unmerged, dirty, foreign.claudeTree, foreign.ompTree, foreign.otherTree, foreign.codexFolder]) assert.equal(existsSync(path), true, path);
  for (const branch of ["feat/CLEAN-3-open", "feat/CLEAN-4-dirty", "claude/agent-1", "omp/job-7", "side/work"]) assert.equal(branchExists(world, repo.dir, branch), true, branch);
  assert.deepEqual(foreignTable(listed(world, repo)), tableBefore);
});

test("apply recomputes: a candidate that changed is skipped and the exit is non-zero, a new candidate refuses the whole apply, and another session or an unknown id is refused", (t) => {
  const { world, repo } = activated(t);
  const first = mergedHeld(world, repo, { key: "CLEAN-5", branch: "feat/CLEAN-5-late", session: SESSION_A });
  const second = mergedHeld(world, repo, { key: "CLEAN-6", branch: "feat/CLEAN-6-quiet", session: SESSION_A });
  const shown = preview(world, repo);
  commitIn(world, first.tree, { file: "late.txt", message: "feat: after the preview" });
  const partial = exits(apply(world, repo, previewId(shown)), 1, "apply after a change");
  assert.ok(partial.stdout.includes(`skipped ${first.tree}: it changed after the preview`), partial.stdout);
  assert.ok(partial.stdout.includes(`removed ${second.tree}`), partial.stdout);
  assert.match(partial.stdout, /1 not removed: fix the reason and run calmer cleanup again/);
  assert.deepEqual([existsSync(first.tree), branchExists(world, repo.dir, "feat/CLEAN-5-late"), readChain(world, "CLEAN-5").head.state], [true, true, "held"]);
  assert.equal(branchExists(world, repo.dir, "feat/CLEAN-6-quiet"), false);
  const stale = previewId(preview(world, repo));
  const added = mergedHeld(world, repo, { key: "CLEAN-7", branch: "feat/CLEAN-7-new", session: SESSION_A });
  const refused = exits(apply(world, repo, stale), 1, "apply after a new candidate");
  assert.match(refused.stderr + refused.stdout, /the candidates changed since the preview \(feat\/CLEAN-7-new is new\): run calmer cleanup again/);
  assert.equal(existsSync(added.tree), true);
  const current = previewId(preview(world, repo));
  const other = exits(apply(world, repo, current, SESSION_B), 1, "apply from another session");
  assert.match(other.stderr + other.stdout, /the preview is refused \(session\): it was made in another session/);
  const unknown = exits(apply(world, repo, "0123456789abcdef"), 1, "apply of an unknown preview");
  assert.match(unknown.stderr + unknown.stdout, /there is no preview 0123456789abcdef: run calmer cleanup first/);
  assert.equal(existsSync(added.tree), true);
  ok(apply(world, repo, current), "apply by the session that previewed");
  assert.equal(existsSync(added.tree), false);
});

test("cleanup has no all-merged flag and rejects an unknown kind: both are usage errors that remove nothing", (t) => {
  const { world, repo } = activated(t);
  const { tree } = mergedHeld(world, repo, { key: "CLEAN-8", branch: "feat/CLEAN-8-flag", session: SESSION_A });
  for (const args of [["cleanup", "--all-merged"], ["cleanup", "--only", "nothing"]]) {
    const refused = exits(world.calmer(args, { cwd: repo.dir, extra: SESSION_A }), 2, args.join(" "));
    assert.match(refused.stderr + refused.stdout, /usage: calmer cleanup/);
  }
  const state = ok(world.calmer(["cleanup", "--only", "state"], { cwd: repo.dir, extra: SESSION_A }), "cleanup --only state");
  assert.equal(state.stdout.includes(tree), false);
  assert.deepEqual([existsSync(tree), registered(world, repo.dir).length], [true, 2]);
});

test("a resurrected branch name keeps the earlier pin and a nested name never collides with it", (t) => {
  const { world, repo } = activated(t);
  const branch = "feat/RES-a";
  const first = mergedHeld(world, repo, { key: "RES-1", branch, session: SESSION_A });
  pruned(world, repo);
  const [kept] = pinsOf(world, repo.dir, branch);
  assert.equal(kept.sha, first.tip);
  const second = mergedHeld(world, repo, { key: "RES-2", branch, session: SESSION_A });
  pruned(world, repo);
  const pins = pinsOf(world, repo.dir, branch);
  assert.deepEqual(pins.map((pin) => pin.sha), [first.tip, second.tip]);
  assert.equal(new Set(pins.map((pin) => pin.ref)).size, 2);
  assert.deepEqual(pins[0], kept);
  const nested = mergedHeld(world, repo, { key: "RES-3", branch: `${branch}/b`, session: SESSION_A });
  pruned(world, repo);
  assert.deepEqual(pinsOf(world, repo.dir, branch), pins);
  assert.deepEqual(pinsOf(world, repo.dir, `${branch}/b`).map((pin) => pin.sha), [nested.tip]);
});

test("a Calmer-locked worktree survives git worktree prune and gc while its folder is away, and a pin keeps a squash-merged commit through a gc that drops loose ones", (t) => {
  const { world, repo } = activated(t);
  const old = mergedHeld(world, repo, { key: "SWEEP-1", branch: "feat/SWEEP-1-old", session: SESSION_A, squash: true });
  pruned(world, repo);
  const live = claim(world, repo, { key: "SWEEP-2", branch: "feat/SWEEP-2-live", session: SESSION_A });
  commitIn(world, live, { file: "live.txt", message: "wip: live" });
  const loose = world.gitOk(["commit-tree", "-m", "loose", "HEAD^{tree}"], { cwd: repo.dir });
  const away = `${live}.away`;
  renameSync(live, away);
  world.gitOk(["worktree", "prune", "--expire", "now"], { cwd: repo.dir });
  world.gitOk(["reflog", "expire", "--expire=now", "--all"], { cwd: repo.dir });
  world.gitOk(["gc", "-q", "--prune=now"], { cwd: repo.dir });
  const survivor = registered(world, repo.dir).find((item) => item.path === live);
  assert.equal(survivor?.lockReason, "calmer key=SWEEP-2");
  renameSync(away, live);
  assert.equal(readFileSync(join(live, "live.txt"), "utf8"), "work\n");
  assert.equal(world.git(["cat-file", "-t", loose], { cwd: repo.dir }).status, 128, "gc dropped the loose commit, so the sweep really ran");
  assert.equal(world.gitOk(["cat-file", "-t", old.tip], { cwd: repo.dir }), "commit");
  assert.equal(world.gitOk(["show", `${pinsOf(world, repo.dir, "feat/SWEEP-1-old")[0].ref}:SWEEP-1.txt`], { cwd: repo.dir }), "work");
  assert.match(listed(world, repo), /SWEEP-2 held feat\/SWEEP-2-live /);
  console.log("sweep survival: git worktree prune and gc survived; the claude, codex and omp cleanups are not run (the offline run starts no client)");
});
