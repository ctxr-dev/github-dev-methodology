import assert from "node:assert/strict";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { OWN_RULES_LINE } from "../../plugins/calmer/skills/calmer/scripts/core/naming/own.mjs";
import { adopt } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/adopt.mjs";
import { applyCleanup, previewCleanup } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/cleanup.mjs";
import { listAll } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/list.mjs";
import { repairKey } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/repair.mjs";
import { release, work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { newRecord } from "../../plugins/calmer/skills/calmer/scripts/core/leases/record.mjs";
import { stateRecord } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/kit.mjs";
import { SEED } from "../seams/lib/masker.mjs";
import { git as sh, GONE_PROCESS, makeEnv, publish, SESSION_B } from "./lib/env.mjs";

const OWN = { "naming.branch": { mode: "own" }, "worktrees.copy_list": [] };
const ownKit = (env, session, extra) => env.kit(session, { config: (key) => OWN[key], ...extra });
const layout = (env) => join(env.home, "worktrees/github.com/acme/widgets");
const chainOf = (env, key) => env.kit().chains.read(env.kit().chains.dirOf(env.kit().repository.identity, key));
const KEY_LINE = "Work key: ABC-123. Name the branch, the PR title and the description with your own rules; Calmer checks none of them.";
const detachedHead = (path) => sh(path, "rev-parse", "--abbrev-ref", "HEAD") === "HEAD";

test("own-rules work makes a detached locked worktree named by the key and prints the work key line", async (t) => {
  const env = makeEnv(t);
  const result = await work(ownKit(env), { key: "ABC-123" });
  assert.equal(result.exit, 0, result.lines.join("\n"));
  const path = join(layout(env), "ABC-123");
  assert.equal(detachedHead(path), true);
  assert.equal(sh(path, "rev-parse", "HEAD"), sh(env.repo, "rev-parse", "origin/main"));
  const listed = sh(env.repo, "worktree", "list", "--porcelain");
  assert.match(listed, /locked calmer key=ABC-123/);
  assert.ok(listed.split("\n\n").some((block) => block.includes(`worktree ${path}`) && block.includes("detached")));
  assert.equal(result.lines.at(-1), KEY_LINE);
  assert.equal(result.data.contextLine, KEY_LINE);
  assert.equal(OWN_RULES_LINE, KEY_LINE.replace("Work key: ABC-123. ", ""));
  assert.equal(result.lines.some((line) => line.startsWith("branch:")), false);
  assert.equal(sh(env.repo, "branch", "--format=%(refname:short)"), "main");
  const chain = chainOf(env, "ABC-123");
  assert.deepEqual(chain.records.map((record) => [record.state, record.branch]), [["creating", null], ["held", null]]);
});

test("own-rules work by the same session reuses the worktree, repeats the line and writes nothing", async (t) => {
  const env = makeEnv(t);
  await work(ownKit(env), { key: "ABC-123" });
  const again = await work(ownKit(env), { key: "ABC-123" });
  assert.equal(again.exit, 0);
  assert.equal(again.data.reused, true);
  assert.equal(again.lines.at(-1), KEY_LINE);
  assert.equal(chainOf(env, "ABC-123").records.length, 2);
});

test("a released key gets a fresh detached worktree and never inherits an old branch name", async (t) => {
  const env = makeEnv(t);
  await work(ownKit(env), { key: "ABC-5" });
  const path = join(layout(env), "ABC-5");
  sh(path, "switch", "-q", "-c", "agent-five");
  assert.equal((await release(ownKit(env), { key: "ABC-5" })).exit, 0);
  sh(env.repo, "worktree", "remove", path);
  const second = await work(ownKit(env), { key: "ABC-5" });
  assert.equal(second.exit, 0, second.lines.join("\n"));
  assert.equal(detachedHead(path), true);
  assert.equal(second.lines.some((line) => line.startsWith("branch:")), false);
  assert.equal(chainOf(env, "ABC-5").head.branch, null);
});

test("an explicit branch in own-rules mode is created in the key folder and not renamed", async (t) => {
  const env = makeEnv(t);
  const result = await work(ownKit(env), { key: "ABC-7", branch: "mine/seven" });
  assert.equal(result.exit, 0, result.lines.join("\n"));
  const path = join(layout(env), "ABC-7");
  assert.equal(sh(path, "rev-parse", "--abbrev-ref", "HEAD"), "mine/seven");
  assert.ok(result.lines.includes("branch: mine/seven"));
  assert.equal(chainOf(env, "ABC-7").head.branch, "mine/seven");
});

test("own-rules work with no key makes a slug-and-suffix folder, locks it with the plain reason and leases nothing", async (t) => {
  const env = makeEnv(t);
  const result = await work(ownKit(env), { key: null });
  assert.equal(result.exit, 0, result.lines.join("\n"));
  const folders = readdirSync(layout(env));
  assert.equal(folders.length, 1);
  assert.match(folders[0], /^work-[a-z0-9]{4}$/);
  const path = join(layout(env), folders[0]);
  assert.equal(detachedHead(path), true);
  assert.match(sh(env.repo, "worktree", "list", "--porcelain"), /^locked calmer$/m);
  assert.equal(result.lines.at(-1), OWN_RULES_LINE);
  assert.ok(result.lines.includes("no lease: this worktree has no work key"));
  assert.deepEqual(env.kit().chains.keys(env.kit().repository.identity), []);
  const second = await work(ownKit(env), { key: null });
  assert.equal(second.exit, 0);
  assert.equal(readdirSync(layout(env)).length, 2);
  const table = await listAll(ownKit(env));
  assert.deepEqual(table.leased, []);
  assert.equal(table.untracked.length, 2);
});

test("with a pattern or a bad naming answer there is no keyless work and nothing is created", async (t) => {
  const env = makeEnv(t);
  const plain = await work(env.kit(), { key: null });
  assert.equal(plain.exit, 2);
  assert.match(plain.lines[0], /a work key is needed unless your own rules name the branch/);
  const bad = await work(env.kit(undefined, { config: (key) => (key === "naming.branch" ? { mode: "weird" } : []) }), { key: "ABC-9" });
  assert.equal(bad.exit, 2);
  assert.match(bad.lines[0], /naming\.branch must be/);
  assert.equal(existsSync(join(env.home, "worktrees")), false);
  const dashed = await work(ownKit(env), { key: "ABC-9", base: "-evil" });
  assert.equal(dashed.exit, 2);
  assert.equal(existsSync(join(env.home, "worktrees")), false);
});

test("template mode is unchanged: a key still gets its named branch", async (t) => {
  const env = makeEnv(t);
  const result = await work(env.kit(), { key: "ABC-8", branch: "feat/abc-8" });
  assert.equal(result.exit, 0);
  assert.equal(detachedHead(join(layout(env), "feat-abc-8")), false);
  assert.equal(result.data.contextLine, null);
  assert.equal(result.lines.includes(KEY_LINE), false);
});

test("list notices the branch the agent made, prints the change once and records it with the holder's identity", async (t) => {
  const env = makeEnv(t);
  await work(ownKit(env), { key: "ABC-123" });
  const path = join(layout(env), "ABC-123");
  sh(path, "switch", "-q", "-c", "agent-x");
  const first = await listAll(ownKit(env, SESSION_B));
  assert.deepEqual(first.alerts, ["ABC-123: branch changed: (detached) to agent-x"]);
  assert.deepEqual([first.leased[0].branch, first.leased[0].recordedBranch, first.leased[0].epoch], ["agent-x", "agent-x", 3]);
  const head = chainOf(env, "ABC-123").head;
  assert.deepEqual([head.state, head.branch, head.session_id, head.client, head.epoch], ["held", "agent-x", "sess-A", "claude", 3]);
  const second = await listAll(ownKit(env));
  assert.deepEqual(second.alerts, []);
  assert.equal(chainOf(env, "ABC-123").records.length, 3);
});

test("list prints the change and keeps the chain when the new branch name looks like a token", async (t) => {
  const env = makeEnv(t);
  await work(ownKit(env), { key: "ABC-123" });
  sh(join(layout(env), "ABC-123"), "switch", "-q", "-c", `feat/${SEED}`);
  const table = await listAll(ownKit(env));
  assert.equal(table.alerts.length, 1);
  assert.equal(table.leased[0].recordedBranch, null);
  assert.equal(chainOf(env, "ABC-123").records.length, 2);
});

test("a stale observation is dropped when another writer moved the lease first", async (t) => {
  const env = makeEnv(t);
  await work(ownKit(env), { key: "ABC-123" });
  sh(join(layout(env), "ABC-123"), "switch", "-q", "-c", "agent-x");
  const kit = ownKit(env);
  const chains = { ...kit.chains, append: async (dir, args) => {
    await kit.chains.append(dir, { head: args.head, record: newRecord(stateRecord(kit, args.head, { state: "held", client: "omp", sessionId: "sess-B" })) });
    return kit.chains.append(dir, args);
  } };
  const table = await listAll({ ...kit, chains });
  assert.equal(table.leased[0].recordedBranch, null);
  const head = chainOf(env, "ABC-123").head;
  assert.deepEqual([head.session_id, head.branch, head.epoch], ["sess-B", null, 3]);
});

test("release records the branch the agent made", async (t) => {
  const env = makeEnv(t);
  await work(ownKit(env), { key: "ABC-123" });
  sh(join(layout(env), "ABC-123"), "switch", "-q", "-c", "agent-x");
  const done = await release(ownKit(env), { key: "ABC-123" });
  assert.equal(done.lines[0], "branch changed: (detached) to agent-x");
  assert.deepEqual([chainOf(env, "ABC-123").head.state, chainOf(env, "ABC-123").head.branch], ["released", "agent-x"]);
});

test("a detached worktree that the agent never switched stays detached in every view", async (t) => {
  const env = makeEnv(t);
  await work(ownKit(env), { key: "ABC-123" });
  const table = await listAll(ownKit(env));
  assert.deepEqual([table.alerts, table.leased[0].branch, table.leased[0].branchChanged], [[], null, false]);
  const done = await release(ownKit(env), { key: "ABC-123" });
  assert.deepEqual(done.lines, ["released ABC-123 and unlocked its worktree"]);
});

async function mergedOwn(env, key, name) {
  assert.equal((await work(ownKit(env), { key })).exit, 0);
  const path = join(layout(env), key);
  sh(path, "switch", "-q", "-c", name);
  writeFileSync(join(path, `${name}.txt`), "w\n");
  sh(path, "add", "-A");
  sh(path, "commit", "-q", "-m", `work ${key}`);
  sh(env.repo, "merge", "--squash", name);
  sh(env.repo, "commit", "-q", "-m", `squash ${key}`);
  publish(env.repo);
  return path;
}

test("cleanup prunes an own-rules worktree by the branch the agent made and records that branch", async (t) => {
  const env = makeEnv(t);
  const path = await mergedOwn(env, "ABC-11", "agent-eleven");
  const tip = sh(env.repo, "rev-parse", "agent-eleven");
  const preview = await previewCleanup(ownKit(env), { only: null });
  assert.deepEqual(preview.data.candidates.map((row) => [row.key, row.branch]), [["ABC-11", "agent-eleven"]]);
  const done = await applyCleanup(ownKit(env), { id: preview.data.previewId });
  assert.equal(done.exit, 0, done.lines.join("\n"));
  assert.equal(existsSync(path), false);
  assert.equal(sh(env.repo, "branch", "--list", "agent-eleven"), "");
  assert.match(sh(env.repo, "for-each-ref", "--format=%(objectname)", "refs/calmer/pruned/agent-eleven"), new RegExp(tip));
  const records = chainOf(env, "ABC-11").records;
  assert.deepEqual(records.slice(-2).map((record) => [record.state, record.branch]), [["pruning", "agent-eleven"], ["released", "agent-eleven"]]);
});

test("an own-rules key whose recorded branch is merged and still there is not resurrected", async (t) => {
  const env = makeEnv(t);
  assert.equal((await work(ownKit(env), { key: "ABC-12" })).exit, 0);
  const path = join(layout(env), "ABC-12");
  sh(path, "switch", "-q", "-c", "agent-twelve");
  writeFileSync(join(path, "a.txt"), "a\n");
  sh(path, "add", "-A");
  sh(path, "commit", "-q", "-m", "a");
  sh(env.repo, "merge", "-q", "--no-ff", "-m", "merge", "agent-twelve");
  publish(env.repo);
  assert.equal((await release(ownKit(env), { key: "ABC-12" })).exit, 0);
  const again = await work(ownKit(env), { key: "ABC-12" });
  assert.equal(again.exit, 1);
  assert.match(again.lines[0], /ABC-12 was already merged on agent-twelve and is never resurrected: ask for ABC-12-2/);
});

test("repair of a pruning head with no branch alerts that the worktree vanished and does not look for pins", async (t) => {
  const env = makeEnv(t);
  await work(ownKit(env), { key: "ABC-13" });
  const path = join(layout(env), "ABC-13");
  sh(env.repo, "worktree", "unlock", path);
  sh(env.repo, "worktree", "remove", path);
  const kit = ownKit(env);
  const dir = kit.chains.dirOf(kit.repository.identity, "ABC-13");
  const head = kit.chains.read(dir).head;
  await kit.chains.append(dir, { head, record: newRecord(stateRecord(kit, head, { state: "pruning", creator: GONE_PROCESS })) });
  const result = await repairKey(ownKit(env), "ABC-13");
  assert.equal(result.alerts.length, 1);
  assert.match(result.alerts[0], /worktree vanished while the lease was held/);
  assert.equal(chainOf(env, "ABC-13").head.state, "released");
  assert.equal(sh(env.repo, "for-each-ref", "refs/calmer/pruned/null"), "");
});

test("a plain detached worktree in the key folder is adopted in place and locked with the key", async (t) => {
  const env = makeEnv(t);
  const path = join(layout(env), "ABC-14");
  sh(env.repo, "worktree", "add", "-q", "--detach", path);
  const asked = await adopt(ownKit(env), { key: "ABC-14" });
  assert.equal(asked.exit, 4);
  const done = await adopt(ownKit(env), { key: "ABC-14", confirm: true });
  assert.equal(done.exit, 0, done.lines.join("\n"));
  const head = chainOf(env, "ABC-14").head;
  assert.deepEqual([head.branch, head.state, head.path.endsWith("ABC-14")], [null, "held", true]);
  assert.match(sh(env.repo, "worktree", "list", "--porcelain"), /locked calmer key=ABC-14/);
});

test("adopting a lease whose worktree was detached again keeps the recorded branch", async (t) => {
  const env = makeEnv(t);
  await work(env.kit(SESSION_B), { key: "ABC-15", branch: "b15" });
  sh(join(layout(env), "b15"), "switch", "-q", "--detach");
  const done = await adopt(env.kit(), { key: "ABC-15", confirm: true });
  assert.equal(done.exit, 0, done.lines.join("\n"));
  assert.equal(chainOf(env, "ABC-15").head.branch, "b15");
});
