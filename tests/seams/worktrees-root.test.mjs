import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, parse } from "node:path";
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
  worktreesRootOverlap,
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
  assert.equal("worktrees" in homeTree(home), false);
  assert.deepEqual(worktreeRoots(home), ["/Users/u/Calmer/worktrees", join(home, "worktrees")]);
});

test("D852: with no recorded root the only worktrees root is the legacy folder", (t) => {
  const home = homeOf(t);
  assert.deepEqual(worktreeRoots(home), [join(home, "worktrees")]);
});

test("D852: the home tree lists its worktrees folder only while that folder is the root in use", (t) => {
  const bare = homeOf(t);
  assert.equal(homeTree(bare).worktrees, worktreesRoot(bare));
  const named = homeOf(t);
  writeFileSync(join(named, "config.json"), JSON.stringify({ v: 2, scope: "global", set: { [WORKTREES_ROOT_KEY]: join(named, "worktrees") } }));
  assert.equal(homeTree(named).worktrees, worktreesRoot(named));
  const moved = homeOf(t, { [WORKTREES_ROOT_KEY]: "/Users/u/Calmer/worktrees" });
  assert.equal(Object.values(homeTree(moved)).includes(legacyWorktreesRoot(moved)), false);
  assert.deepEqual(Object.keys(homeTree(moved)), Object.keys(homeTree(bare)).filter((key) => key !== "worktrees"));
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

test("D895: a folder that is the Calmer home, lies inside it or holds it overlaps the home", (t) => {
  const home = homeOf(t);
  assert.equal(worktreesRootOverlap(home, home), "is-home");
  assert.equal(worktreesRootOverlap(home, join(home, "work")), "inside-home");
  assert.equal(worktreesRootOverlap(home, join(home, "leases")), "inside-home");
  assert.equal(worktreesRootOverlap(home, join(home, "worktrees", "extra")), "inside-home");
  assert.equal(worktreesRootOverlap(home, dirname(home)), "holds-home");
  assert.equal(worktreesRootOverlap(home, parse(home).root), "holds-home");
});

test("D895: the worktrees folder of the home and folders beside the home do not overlap it", (t) => {
  const home = homeOf(t);
  assert.equal(worktreesRootOverlap(home, join(home, "worktrees")), null);
  assert.equal(worktreesRootOverlap(home, `${home}-work`), null);
  assert.equal(worktreesRootOverlap(home, join(dirname(home), "Calmer", "worktrees")), null);
});

test("D895: a folder whose name starts with two dots inside the home still overlaps it", (t) => {
  const home = homeOf(t);
  assert.equal(worktreesRootOverlap(home, join(home, "..work")), "inside-home");
});

test("D895: a folder that reaches the home through a link overlaps it", (t) => {
  const home = homeOf(t);
  const holder = mkdtempSync(join(tmpdir(), "calmer-wt-link-"));
  t.after(() => rmSync(holder, { recursive: true, force: true }));
  const link = join(holder, "home-link");
  symlinkSync(home, link);
  assert.equal(worktreesRootOverlap(home, join(link, "work")), "inside-home");
  assert.equal(worktreesRootOverlap(link, join(home, "work")), "inside-home");
  assert.equal(worktreesRootOverlap(home, link), "is-home");
});

test("D895: a folder typed in another letter case than the home overlaps it when the filesystem ignores case", (t) => {
  const home = homeOf(t);
  const retyped = join(dirname(home), basename(home).toUpperCase());
  if (!existsSync(retyped)) return t.skip("not run: this filesystem keeps letter case");
  assert.equal(worktreesRootOverlap(home, join(retyped, "work")), "inside-home");
  assert.equal(worktreesRootOverlap(retyped, join(home, "work")), "inside-home");
  assert.equal(worktreesRootOverlap(home, retyped), "is-home");
});
