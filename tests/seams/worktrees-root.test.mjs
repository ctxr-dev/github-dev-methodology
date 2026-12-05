import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  WORKTREES_ROOT_KEY,
  defaultWorktreesRoot,
  homeTree,
  legacyWorktreesRoot,
  recordedWorktreesRoot,
  worktreeRoots,
  worktreesDir,
  worktreesRoot,
} from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";

const IDENTITY = { host: "github.com", owner: "o", repo: "r" };

function homeOf(t, config) {
  const home = mkdtempSync(join(tmpdir(), "calmer-wt-root-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  if (config !== undefined) writeFileSync(join(home, "config.json"), typeof config === "string" ? config : JSON.stringify({ v: 2, scope: "global", set: config }));
  return home;
}

test("D852: the default worktrees root is a visible folder of the account, not a dot folder", () => {
  assert.equal(defaultWorktreesRoot("/Users/u"), "/Users/u/Calmer/worktrees");
  assert.equal(defaultWorktreesRoot("/Users/u").split("/").some((part) => part.startsWith(".")), false);
});

test("D852: a home with no recorded root keeps the legacy worktrees folder", (t) => {
  for (const home of [homeOf(t), homeOf(t, { profile: "flow" })]) {
    assert.equal(worktreesRoot(home), join(home, "worktrees"));
    assert.equal(worktreesRoot(home), legacyWorktreesRoot(home));
    assert.equal(recordedWorktreesRoot(home), null);
    assert.equal(worktreesDir(home, IDENTITY), join(home, "worktrees", "github.com", "o", "r"));
  }
});

test("D852: a root recorded in the home config moves every worktree folder and leaves the legacy folder alone", (t) => {
  const home = homeOf(t, { [WORKTREES_ROOT_KEY]: "/Users/u/Calmer/worktrees" });
  assert.equal(recordedWorktreesRoot(home), "/Users/u/Calmer/worktrees");
  assert.equal(worktreesRoot(home), "/Users/u/Calmer/worktrees");
  assert.equal(worktreesDir(home, IDENTITY), "/Users/u/Calmer/worktrees/github.com/o/r");
  assert.equal(worktreesDir(home, { host: "local", repo: "0123456789abcdef" }), "/Users/u/Calmer/worktrees/local/0123456789abcdef");
  assert.equal(homeTree(home).worktrees, join(home, "worktrees"));
  assert.deepEqual(worktreeRoots(home), ["/Users/u/Calmer/worktrees", join(home, "worktrees")]);
});

test("D852: with no recorded root the only worktrees root is the legacy folder", (t) => {
  const home = homeOf(t);
  assert.deepEqual(worktreeRoots(home), [join(home, "worktrees")]);
});

test("D852: a recorded root that is relative, empty or not text is not honoured, and neither is a config that cannot be read", (t) => {
  for (const value of ["relative/wt", "", 7, null, ["/abs"]]) {
    const home = homeOf(t, { [WORKTREES_ROOT_KEY]: value });
    assert.equal(worktreesRoot(home), join(home, "worktrees"));
  }
  const broken = homeOf(t, "{not json");
  assert.equal(worktreesRoot(broken), join(broken, "worktrees"));
});

test("D852: no environment variable moves the worktrees root", (t) => {
  const home = homeOf(t, { [WORKTREES_ROOT_KEY]: "/Users/u/Calmer/worktrees" });
  const names = ["OMP_WORKTREE_DIR", "CALMER_WORKTREES", "CALMER_WORKTREES_ROOT", "CALMER_HOME"];
  const saved = names.map((name) => [name, process.env[name]]);
  for (const name of names) process.env[name] = "/elsewhere";
  try {
    assert.equal(worktreesRoot(home), "/Users/u/Calmer/worktrees");
    assert.equal(worktreesRoot(homeOf(t)).startsWith("/elsewhere"), false);
  } finally {
    for (const [name, value] of saved) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
