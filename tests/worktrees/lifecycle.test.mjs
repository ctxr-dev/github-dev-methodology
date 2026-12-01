import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { copyIntoWorktree, parseWorktreeInclude } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/copy-list.mjs";
import { checkRefName } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/names.mjs";
import { listAll } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/list.mjs";
import { work, release } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { run as runWork } from "../../plugins/calmer/skills/calmer/scripts/commands/work.mjs";
import { run as runCleanup } from "../../plugins/calmer/skills/calmer/scripts/commands/cleanup.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { git as sh, makeEnv, publish, SESSION_A, SESSION_B } from "./lib/env.mjs";

const worktreeOf = (env, key) => env.kit().chains.read(env.kit().chains.dirOf(env.kit().repository.identity, key));

test("the claim comes before the worktree and the worktree is locked with the calmer reason", async (t) => {
  const env = makeEnv(t);
  const kit = env.kit();
  const result = await work(kit, { key: "ABC-1", branch: "feat/abc-1" });
  assert.equal(result.exit, 0, result.lines.join("\n"));
  const path = join(env.home, "worktrees/github.com/acme/widgets/feat-abc-1");
  assert.ok(existsSync(join(path, "README.md")));
  const list = sh(env.repo, "worktree", "list", "--porcelain");
  assert.match(list, /locked calmer key=ABC-1/);
  const chain = worktreeOf(env, "ABC-1");
  assert.deepEqual(chain.records.map((record) => record.state), ["creating", "held"]);
  assert.equal(chain.records[0].creator_pid > 0, true);
  assert.equal(chain.head.session_id, "sess-A");
  assert.match(result.lines[0], /^lease: ABC-1 held by claude session sess-A at /);
});

test("a lost claim creates no worktree and writes no record", async (t) => {
  const env = makeEnv(t);
  const first = await work(env.kit(SESSION_B), { key: "ABC-2", branch: "b2" });
  assert.equal(first.exit, 0);
  const lost = await work(env.kit(SESSION_A), { key: "ABC-2", branch: "b2" });
  assert.equal(lost.exit, 4);
  assert.match(lost.lines[0], /held by omp session sess-B/);
  assert.equal(worktreeOf(env, "ABC-2").records.length, 2);
  assert.deepEqual(readdirSync(join(env.home, "worktrees/github.com/acme/widgets")), ["b2"]);
});

test("one branch per key, and a merged key is never resurrected", async (t) => {
  const env = makeEnv(t);
  assert.equal((await work(env.kit(), { key: "ABC-3", branch: "feat/one" })).exit, 0);
  assert.equal((await release(env.kit(), { key: "ABC-3" })).exit, 0);
  const second = await work(env.kit(), { key: "ABC-3", branch: "feat/two" });
  assert.equal(second.exit, 1);
  assert.match(second.lines[0], /already has the branch feat\/one/);
  const path = join(env.home, "worktrees/github.com/acme/widgets/feat-one");
  writeFileSync(join(path, "work.txt"), "w\n");
  sh(path, "add", "-A");
  sh(path, "commit", "-q", "-m", "work");
  sh(env.repo, "worktree", "remove", "--force", path);
  sh(env.repo, "merge", "-q", "--no-ff", "-m", "merge", "feat/one");
  publish(env.repo);
  const again = await work(env.kit(), { key: "ABC-3" });
  assert.equal(again.exit, 1);
  assert.match(again.lines[0], /never resurrected: ask for ABC-3-2/);
});

test("a branch held by another tool is named instead of git's raw error", async (t) => {
  const env = makeEnv(t);
  const other = join(env.base, "other-tool");
  sh(env.repo, "worktree", "add", "-q", "-b", "taken", other);
  const result = await work(env.kit(), { key: "ABC-4", branch: "taken" });
  assert.equal(result.exit, 1);
  assert.match(result.lines[0], /checked out in .*other-tool, which another tool made/);
  assert.equal(worktreeOf(env, "ABC-4").records.length, 0);
});

test("release writes its epoch first and unlocks only a calmer lock", async (t) => {
  const env = makeEnv(t);
  await work(env.kit(), { key: "ABC-5", branch: "b5" });
  const path = join(env.home, "worktrees/github.com/acme/widgets/b5");
  const done = await release(env.kit(), { key: "ABC-5" });
  assert.equal(done.exit, 0);
  assert.equal(worktreeOf(env, "ABC-5").head.state, "released");
  assert.doesNotMatch(sh(env.repo, "worktree", "list", "--porcelain"), /locked/);
  const foreign = join(env.base, "foreign");
  sh(env.repo, "worktree", "add", "-q", "-b", "fb", foreign);
  sh(env.repo, "worktree", "lock", "--reason", "mine", foreign);
  const kit = env.kit();
  const dir = kit.chains.dirOf(kit.repository.identity, "ABC-6");
  const { newRecord } = await import("../../plugins/calmer/skills/calmer/scripts/core/leases/record.mjs");
  await kit.chains.append(dir, { head: null, record: newRecord({ key: "ABC-6", branch: "fb", path: foreign, commonDir: kit.repository.commonDir, epoch: 1, state: "held", client: "claude", sessionId: "sess-A", now: 1_700_000_000_000 }) });
  assert.equal((await release(env.kit(), { key: "ABC-6" })).exit, 0);
  assert.match(sh(env.repo, "worktree", "list", "--porcelain"), /locked mine/);
  assert.equal(statSync(path).isDirectory(), true);
});

test("release reports a renamed branch and records the new one", async (t) => {
  const env = makeEnv(t);
  await work(env.kit(), { key: "ABC-7", branch: "old-name" });
  const path = join(env.home, "worktrees/github.com/acme/widgets/old-name");
  sh(path, "branch", "-m", "new-name");
  const done = await release(env.kit(), { key: "ABC-7" });
  assert.match(done.lines[0], /^branch changed: old-name to new-name$/);
  assert.equal(worktreeOf(env, "ABC-7").head.branch, "new-name");
});

test("names that start with a dash create nothing and a slash gives a flat folder", async (t) => {
  const env = makeEnv(t);
  for (const name of ["-b", "--detach", "-fexec"]) {
    const result = await work(env.kit(), { key: "ABC-8", branch: name });
    assert.equal(result.exit, 2, name);
  }
  assert.equal(checkRefName("a..b") !== null && checkRefName("ok/name") === null, true);
  assert.equal(existsSync(join(env.home, "worktrees")), false);
  assert.equal((await work(env.kit(), { key: "ABC-9", branch: "feat/v2" })).exit, 0);
  assert.deepEqual(readdirSync(join(env.home, "worktrees/github.com/acme/widgets")), ["feat-v2"]);
});

test("the copy list copies, never links, refuses dotdot, never overwrites and copies .env only when listed", (t) => {
  const env = makeEnv(t);
  mkdirSync(join(env.repo, "conf"));
  writeFileSync(join(env.repo, "conf/app.txt"), "app\n");
  writeFileSync(join(env.repo, "conf/.env"), "SECRET=1\n");
  writeFileSync(join(env.repo, ".env"), "TOP=1\n");
  writeFileSync(join(env.base, "outside.txt"), "no\n");
  symlinkSync(join(env.base, "outside.txt"), join(env.repo, "link.txt"));
  const dest = join(env.base, "dest");
  mkdirSync(dest);
  writeFileSync(join(dest, "kept.txt"), "mine\n");
  writeFileSync(join(env.repo, "kept.txt"), "theirs\n");
  const result = copyIntoWorktree({ atomic: env.atomic, sourceRoot: env.repo, destRoot: dest, listed: ["conf", ".env", "../outside.txt", "kept.txt", "link.txt", "/etc/passwd"] });
  assert.deepEqual(result.copied.sort(), [".env", "conf/app.txt"]);
  assert.deepEqual(result.kept, ["kept.txt"]);
  assert.equal(readFileSync(join(dest, "kept.txt"), "utf8"), "mine\n");
  assert.equal(existsSync(join(dest, "conf/.env")), false);
  assert.equal(existsSync(join(env.base, "dest/../outside.txt")), true);
  const reasons = result.refused.map((item) => item.entry);
  for (const entry of ["../outside.txt", "link.txt", "/etc/passwd", "conf/.env"]) assert.ok(reasons.includes(entry), entry);
  assert.equal(statSync(join(dest, "conf/app.txt")).isFile(), true);
  assert.deepEqual(parseWorktreeInclude("# c\nfoo/bar\n*.log\n!x\n./baz/\n").entries, ["foo/bar", "baz"]);
});

test("work copies the listed files and a project .worktreeinclude into the new worktree", async (t) => {
  const env = makeEnv(t);
  writeFileSync(join(env.repo, ".env"), "TOP=1\n");
  writeFileSync(join(env.repo, "extra.txt"), "x\n");
  writeFileSync(join(env.repo, ".worktreeinclude"), "extra.txt\n");
  const result = await work(env.kit(undefined, { config: (key) => (key === "worktrees.copy_list" ? [".env"] : undefined) }), { key: "ABC-10", branch: "c10", listed: [".env"] });
  assert.equal(result.exit, 0);
  const path = join(env.home, "worktrees/github.com/acme/widgets/c10");
  assert.equal(readFileSync(join(path, ".env"), "utf8"), "TOP=1\n");
  assert.equal(readFileSync(join(path, "extra.txt"), "utf8"), "x\n");
  assert.equal(statSync(join(path, ".env")).isSymbolicLink?.() ?? false, false);
});

test("list is derived from the chains and shows untracked, remote-only and foreign rows", async (t) => {
  const env = makeEnv(t, {});
  const kit = env.kit(undefined, { evidence: { openPullsOfMine: async () => [{ branch: "remote-only", number: 7, title: "t" }, { branch: "b11", number: 8 }] } });
  await work(kit, { key: "ABC-11", branch: "b11" });
  const plain = join(env.home, "worktrees/github.com/acme/widgets/plain");
  sh(env.repo, "worktree", "add", "-q", "-b", "plain", plain);
  const codex = join(env.base, "account/.codex/worktrees/abc123");
  mkdirSync(codex, { recursive: true });
  writeFileSync(join(codex, "f.txt"), "12345");
  const table = await listAll(kit, { sizeOf: (path) => (path === codex ? 5 : 1) });
  assert.deepEqual(table.leased.map((row) => [row.key, row.state, row.branch]), [["ABC-11", "held", "b11"]]);
  assert.deepEqual(table.untracked.map((row) => row.branch), ["plain"]);
  assert.deepEqual(table.remote, [{ branch: "remote-only", number: 7, title: "t" }]);
  const unregistered = table.foreign.find((row) => row.path === codex);
  assert.deepEqual({ owner: unregistered.owner, registered: unregistered.registered, size: unregistered.size }, { owner: "codex", registered: false, size: 5 });
  assert.ok(table.foreign.some((row) => row.path === plain && row.registered));
});

test("a client-native worktree is listed as foreign and never leased", async (t) => {
  const env = makeEnv(t);
  const native = join(env.repo, ".claude/worktrees/agent-1");
  mkdirSync(join(env.repo, ".claude/worktrees"), { recursive: true });
  sh(env.repo, "worktree", "add", "-q", "-b", "agent-1", native);
  const table = await listAll(env.kit());
  assert.equal(table.leased.length, 0);
  assert.deepEqual(table.foreign.filter((row) => row.registered).map((row) => row.owner), ["claude"]);
});

test("the commands print usage without a runtime and refuse the retired flag", async (t) => {
  const output = { line: async () => {}, lines: async () => {}, errorLine: async () => {}, json: async () => {} };
  assert.equal((await runWork([], { output, accountHome: tmpDir(t, "nohome-") })).exit, 2);
  assert.equal((await runCleanup(["--all-merged"], { output })).exit, 2);
  assert.equal((await runCleanup(["--only", "everything"], { output })).exit, 2);
});
