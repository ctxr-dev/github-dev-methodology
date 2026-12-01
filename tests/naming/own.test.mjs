import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { NamingError } from "../../plugins/calmer/skills/calmer/scripts/core/naming/errors.mjs";
import { OWN_RULES_LINE, ownFolder, ownWorktree } from "../../plugins/calmer/skills/calmer/scripts/core/naming/own.mjs";
import { tmpDir, writeFiles } from "../seams/lib/tmp.mjs";
import { failure } from "./lib/names.mjs";

const keyed = { root: "/tmp/wt", base: "origin/main" };

test("a keyed folder is named by the key and the worktree is detached and locked", () => {
  const plan = ownWorktree({ key: "ABC-123", ...keyed });
  assert.equal(plan.folder, "ABC-123");
  assert.equal(plan.path, "/tmp/wt/ABC-123");
  assert.equal(plan.reason, "calmer key=ABC-123");
  assert.deepEqual(plan.args, ["worktree", "add", "--detach", "--lock", "--reason", "calmer key=ABC-123", "/tmp/wt/ABC-123", "origin/main"]);
  assert.equal(plan.contextLine, "Work key: ABC-123. Name the branch, the PR title and the description with your own rules; Calmer checks none of them.");
  assert.equal(ownWorktree({ key: "#42", ...keyed }).folder, "42");
  assert.equal(ownWorktree({ key: "#42", ...keyed }).reason, "calmer key=42");
});

test("a folder with no key is a short slug and a 4-character suffix", () => {
  const suffix = () => "ab12";
  assert.equal(ownFolder({ suffix }), "work-ab12");
  assert.equal(ownFolder({ title: "Fix the login page", suffix }), "fix-the-login-page-ab12");
  assert.equal(ownFolder({ title: "Handle empty password at login", suffix }), "handle-empty-ab12");
  assert.equal(ownFolder({ title: "\u65e5\u672c", suffix }), "work-ab12");
  assert.match(ownFolder({}), /^work-[a-z0-9]{4}$/);
  assert.notEqual(ownFolder({}), ownFolder({}));
  const plan = ownWorktree({ ...keyed, suffix });
  assert.equal(plan.reason, "calmer");
  assert.equal(plan.contextLine, OWN_RULES_LINE);
  assert.doesNotMatch(plan.contextLine, /Work key/);
});

test("a hostile key or base cannot leave the root or become an option", () => {
  assert.equal(ownFolder({ key: "../../etc" }), "ETC");
  assert.equal(ownWorktree({ key: "../../etc", ...keyed }).path, "/tmp/wt/ETC");
  assert.match(ownFolder({ key: ".." }), /^work-[a-z0-9]{4}$/);
  assert.match(ownFolder({ key: "a/b c" }), /^A-B-C$/);
  for (const base of ["--force", "-b", "", "a\nb", undefined]) assert.equal(failure(() => ownWorktree({ key: "A-1", root: "/tmp/wt", base })).code, "bad-base", String(base));
  for (const root of ["wt", "", undefined]) assert.equal(failure(() => ownWorktree({ key: "A-1", root, base: "main" })).code, "bad-root", String(root));
  assert.ok(failure(() => ownFolder({ suffix: () => "AB!!" })) instanceof NamingError);
});

test("git accepts the plan: the worktree is detached, locked with the reason and the agent can name its own branch", (t) => {
  const repo = tmpDir(t, "naming-own-");
  const git = (cwd, ...args) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" });
  writeFiles(repo, { "a.txt": "a\n" });
  assert.equal(git(repo, "init", "-q", "-b", "main").status, 0);
  assert.equal(git(repo, "add", ".").status, 0);
  assert.equal(git(repo, "commit", "-q", "-m", "first").status, 0);
  const plan = ownWorktree({ key: "ABC-123", root: `${repo}-worktrees`, base: "main" });
  const added = git(repo, ...plan.args);
  assert.equal(added.status, 0, added.stderr);
  const listed = git(repo, "worktree", "list", "--porcelain").stdout;
  assert.match(listed, /detached/);
  assert.match(listed, /locked calmer key=ABC-123/);
  assert.equal(git(plan.path, "switch", "-c", "ABC-123-my-own-name").status, 0);
  assert.equal(git(plan.path, "branch", "--show-current").stdout.trim(), "ABC-123-my-own-name");
});
