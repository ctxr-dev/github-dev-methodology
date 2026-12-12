import assert from "node:assert/strict";
import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { newRecord } from "../../plugins/calmer/skills/calmer/scripts/core/leases/record.mjs";
import { adopt } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/adopt.mjs";
import { processStart, stateRecord } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/kit.mjs";
import { createPin } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/pin.mjs";
import { VANISHED, repairKey } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/repair.mjs";
import { work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { git as sh, GONE_PROCESS, makeEnv, SESSION_A, SESSION_B } from "./lib/env.mjs";

const headOf = (env, key) => env.kit().chains.read(env.kit().chains.dirOf(env.kit().repository.identity, key));
const tree = (env, folder) => join(env.home, "worktrees/github.com/acme/widgets", folder);

async function push(env, key, fields) {
  const kit = env.kit();
  const dir = kit.chains.dirOf(kit.repository.identity, key);
  const head = kit.chains.read(dir).head;
  return kit.chains.append(dir, { head, record: newRecord(stateRecord(kit, head, fields)) });
}

test("the same session adopts silently and a released lease is adopted silently by anyone", async (t) => {
  const env = makeEnv(t);
  await work(env.kit(), { key: "ABC-1", branch: "b1" });
  const same = await adopt(env.kit(), { key: "ABC-1" });
  assert.equal(same.exit, 0);
  assert.equal(same.lines.some((line) => line.includes("may still be running")), false);
  await push(env, "ABC-1", { state: "released" });
  const other = await adopt(env.kit(SESSION_B), { key: "ABC-1" });
  assert.equal(other.exit, 0);
  assert.equal(headOf(env, "ABC-1").head.session_id, "sess-B");
});

test("another client asks once, changes nothing without confirm and warns when it takes a held lease", async (t) => {
  const env = makeEnv(t);
  await work(env.kit(SESSION_B), { key: "ABC-2", branch: "b2" });
  const asked = await adopt(env.kit(), { key: "ABC-2" });
  assert.equal(asked.exit, 4);
  assert.match(asked.lines[0], /another client \(omp\) holds it/);
  assert.equal(headOf(env, "ABC-2").records.length, 2);
  const taken = await adopt(env.kit(), { key: "ABC-2", confirm: true });
  assert.equal(taken.exit, 0);
  assert.ok(taken.lines.includes("the previous session may still be running"));
  assert.ok(taken.lines.some((line) => /^HEAD [0-9a-f]+, ahead 0, behind 0, 0 dirty files$/.test(line)));
  assert.ok(taken.lines.some((line) => line.startsWith("commit ")));
  assert.equal(headOf(env, "ABC-2").head.client, "claude");
});

test("a pull request of another login is refused and an old epoch is stale", async (t) => {
  const env = makeEnv(t);
  await work(env.kit(SESSION_B), { key: "ABC-3", branch: "b3" });
  const kit = env.kit(SESSION_A, { login: "alice", evidence: { pullFor: async () => ({ state: "open", author: "bob", url: "u" }) } });
  const refused = await adopt(kit, { key: "ABC-3", confirm: true });
  assert.equal(refused.exit, 1);
  assert.match(refused.lines[0], /belongs to bob, not to alice/);
  assert.equal(headOf(env, "ABC-3").records.length, 2);
  assert.equal((await adopt(env.kit(), { key: "ABC-3", epoch: 1, confirm: true })).exit, 5);
});

test("a plain git worktree at the calmer layout is adopted in place", async (t) => {
  const env = makeEnv(t);
  const path = tree(env, "ABC-12-fix");
  sh(env.repo, "worktree", "add", "-q", "-b", "ABC-12-fix", path);
  const asked = await adopt(env.kit(), { key: "ABC-12" });
  assert.equal(asked.exit, 4);
  assert.equal(headOf(env, "ABC-12").records.length, 0);
  const done = await adopt(env.kit(), { key: "ABC-12", confirm: true });
  assert.equal(done.exit, 0);
  const head = headOf(env, "ABC-12").head;
  assert.equal(head.path, realpathSync(path));
  assert.equal(existsSync(path), true);
  assert.match(sh(env.repo, "worktree", "list", "--porcelain"), /locked calmer key=ABC-12/);
});

test("a worktree under another home folder with the same layout is adopted in place and not moved or lost", async (t) => {
  const env = makeEnv(t);
  const path = join(env.base, "account/older-home/worktrees/github.com/acme/widgets/feat/ABC-13-fix");
  mkdirSync(join(path, ".."), { recursive: true });
  sh(env.repo, "worktree", "add", "-q", "-b", "feat/ABC-13-fix", path);
  writeFileSync(join(path, "note.txt"), "keep\n");
  const done = await adopt(env.kit(), { key: "ABC-13", confirm: true });
  assert.equal(done.exit, 0, done.lines.join("\n"));
  assert.equal(headOf(env, "ABC-13").head.path, realpathSync(path));
  assert.equal(existsSync(join(path, "note.txt")), true);
  assert.equal(existsSync(join(env.home, "worktrees")), false);
});

test("a prune that never got past the pin is undone and the worktree is locked again", async (t) => {
  const env = makeEnv(t);
  await work(env.kit(), { key: "ABC-4", branch: "b4" });
  await push(env, "ABC-4", { state: "pruning", creator: GONE_PROCESS });
  sh(env.repo, "worktree", "unlock", tree(env, "b4"));
  const result = await repairKey(env.kit(), "ABC-4");
  assert.equal(headOf(env, "ABC-4").head.state, "held");
  assert.match(sh(env.repo, "worktree", "list", "--porcelain"), /locked calmer key=ABC-4/);
  assert.equal(result.actions.length, 1);
});

test("a prune whose pin matches the branch tip is finished, and a moved branch is kept with an alert", async (t) => {
  const env = makeEnv(t);
  for (const [key, branch, moved] of [["ABC-5", "b5", false], ["ABC-6", "b6", true]]) {
    await work(env.kit(), { key, branch });
    const kit = env.kit();
    const tip = sh(env.repo, "rev-parse", branch);
    assert.equal(createPin(kit.git, env.repo, { branch, sha: tip, now: env.clock.now }).ok, true);
    sh(env.repo, "worktree", "unlock", tree(env, branch));
    sh(env.repo, "worktree", "remove", tree(env, branch));
    await push(env, key, { state: "pruning", creator: GONE_PROCESS });
    if (moved) sh(env.repo, "update-ref", `refs/heads/${branch}`, sh(env.repo, "commit-tree", "-p", tip, "-m", "later", `${tip}^{tree}`));
    const result = await repairKey(env.kit(), key);
    assert.equal(headOf(env, key).head.state, "released");
    assert.equal(sh(env.repo, "branch", "--list", branch) !== "", moved);
    assert.equal(result.alerts.length, moved ? 1 : 0);
  }
});

test("no pin and no worktree raises the vanished alert and writes released", async (t) => {
  const env = makeEnv(t);
  await work(env.kit(), { key: "ABC-7", branch: "b7" });
  sh(env.repo, "worktree", "unlock", tree(env, "b7"));
  sh(env.repo, "worktree", "remove", tree(env, "b7"));
  await push(env, "ABC-7", { state: "pruning", creator: GONE_PROCESS });
  const result = await repairKey(env.kit(), "ABC-7");
  assert.deepEqual(result.alerts, [`ABC-7: ${VANISHED}`]);
  assert.equal(headOf(env, "ABC-7").head.state, "released");
});

test("a creating record is quarantined when its creator is gone or its pid was reused, and left when live", async (t) => {
  const env = makeEnv(t);
  const kit = env.kit();
  const live = { pid: process.pid, start: processStart(env.exec, process.pid) };
  for (const [key, creator, quarantined] of [["ABC-8", { pid: 2147483000, start: "x" }, true], ["ABC-9", { pid: process.pid, start: "Thu Jan  1 00:00:00 1970" }, true], ["ABC-10", live, false]]) {
    const path = tree(env, key.toLowerCase());
    sh(env.repo, "worktree", "add", "-q", "-b", key.toLowerCase(), path);
    const dir = kit.chains.dirOf(kit.repository.identity, key);
    await kit.chains.append(dir, { head: null, record: newRecord({ key, branch: key.toLowerCase(), path: realpathSync(path), commonDir: kit.repository.commonDir, epoch: 1, state: "creating", client: "claude", sessionId: "sess-A", now: env.clock.now, creator }) });
    const result = await repairKey(env.kit(), key);
    assert.equal(headOf(env, key).head === null, quarantined, key);
    assert.deepEqual(result.untracked, quarantined ? [realpathSync(path)] : [], key);
  }
});

test("work repairs a stuck head first", async (t) => {
  const env = makeEnv(t);
  await work(env.kit(), { key: "ABC-11", branch: "b11" });
  sh(env.repo, "worktree", "unlock", tree(env, "b11"));
  sh(env.repo, "worktree", "remove", tree(env, "b11"));
  await push(env, "ABC-11", { state: "pruning", creator: GONE_PROCESS });
  const result = await work(env.kit(), { key: "ABC-11" });
  assert.equal(result.exit, 0, result.lines.join("\n"));
  assert.deepEqual(headOf(env, "ABC-11").records.map((record) => record.state), ["creating", "held", "pruning", "released", "creating", "held"]);
});
