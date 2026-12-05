import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathDropLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/pathdrops.mjs";

function homeWithRoot(t, root) {
  const home = mkdtempSync(join(tmpdir(), "calmer-doctor-path-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  if (root !== undefined) writeFileSync(join(home, "config.json"), JSON.stringify({ v: 2, scope: "global", set: { "worktrees.root": root } }));
  return home;
}

const droppedBy = (home, entry) => pathDropLines({ home, repoRoot: "/work/repo", env: { PATH: `/usr/bin:${entry}` } });

test("D852: a PATH entry below the recorded worktrees root is left out of the PATH Calmer gives its programs", (t) => {
  const home = homeWithRoot(t, "/Users/u/Calmer/worktrees");
  const lines = droppedBy(home, "/Users/u/Calmer/worktrees/github.com/o/r/fix-1/bin");
  assert.equal(lines.length, 1);
  assert.ok(lines[0].message.includes("/Users/u/Calmer/worktrees/github.com/o/r/fix-1/bin"));
});

test("D852: a PATH entry below the legacy worktrees folder is still left out after a root is recorded elsewhere", (t) => {
  const home = homeWithRoot(t, "/Users/u/Calmer/worktrees");
  assert.equal(droppedBy(home, join(home, "worktrees", "github.com", "o", "r", "fix-1", "bin")).length, 1);
});

test("D852: with no recorded root the legacy worktrees folder is the root that is left out", (t) => {
  const home = homeWithRoot(t);
  assert.equal(droppedBy(home, join(home, "worktrees", "github.com", "o", "r", "fix-1", "bin")).length, 1);
  assert.equal(droppedBy(home, "/Users/u/Calmer/worktrees/github.com/o/r/fix-1/bin").length, 0);
});
