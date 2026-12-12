import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { applyCleanup, previewCleanup } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/cleanup.mjs";
import { encodeRecord, epochFileName, newRecord } from "../../plugins/calmer/skills/calmer/scripts/core/leases/record.mjs";
import { createPin, listPins } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/pin.mjs";
import { adopt } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/adopt.mjs";
import { buildPreview, writePreview } from "../../plugins/calmer/skills/calmer/scripts/core/preview.mjs";
import { work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { git as sh, makeEnv, publish, SESSION_A, SESSION_B } from "./lib/env.mjs";

const tree = (env, folder) => join(env.home, "worktrees/github.com/acme/widgets", folder);
const idOf = (preview) => preview.data.previewId;

async function merged(env, key, branch, { squash = true, extra = {} } = {}) {
  const result = await work(env.kit(undefined, extra), { key, branch });
  assert.equal(result.exit, 0, result.lines.join("\n"));
  const path = tree(env, branch.replaceAll("/", "-"));
  writeFileSync(join(path, `${branch.replaceAll("/", "-")}.txt`), "w\n");
  sh(path, "add", "-A");
  sh(path, "commit", "-q", "-m", `work ${key}`);
  if (squash) {
    sh(env.repo, "merge", "--squash", branch);
    sh(env.repo, "commit", "-q", "-m", `squash ${key}`);
  } else sh(env.repo, "merge", "-q", "--no-ff", "-m", `merge ${key}`, branch);
  publish(env.repo);
  return path;
}

const branchExists = (env, name) => sh(env.repo, "branch", "--list", name) !== "";

test("a cleanup without apply prints the table and the preview id and removes nothing", async (t) => {
  const env = makeEnv(t);
  const a = await merged(env, "ABC-1", "a1");
  await merged(env, "ABC-2", "a2");
  mkdirSync(join(a, "node_modules"));
  writeFileSync(join(a, "node_modules/x.js"), "12345");
  const preview = await previewCleanup(env.kit(), { only: null });
  assert.equal(preview.exit, 0);
  assert.match(preview.lines.join("\n"), /preview-id: [0-9a-f]{16}/);
  assert.match(preview.lines.join("\n"), /ignored node_modules \d+ bytes/);
  assert.equal(preview.data.candidates.length, 2);
  assert.equal(existsSync(a), true);
  assert.equal(branchExists(env, "a1"), true);
});

test("apply removes squash-merged worktrees, pins the tip first and deletes the branch", async (t) => {
  const env = makeEnv(t);
  const path = await merged(env, "ABC-3", "s3");
  const tip = sh(env.repo, "rev-parse", "s3");
  const id = idOf(await previewCleanup(env.kit(), { only: null }));
  const done = await applyCleanup(env.kit(), { id });
  assert.equal(done.exit, 0, done.lines.join("\n"));
  assert.equal(existsSync(path), false);
  assert.equal(branchExists(env, "s3"), false);
  const pins = listPins(env.kit().git, env.repo, "s3");
  assert.equal(pins.length, 1);
  assert.equal(pins[0].sha, tip);
  assert.equal(env.kit().chains.read(env.kit().chains.dirOf(env.kit().repository.identity, "ABC-3")).head.state, "released");
});

const terminal = (id) => ({ client: "unknown", id, agentKind: "main", parentId: null });

test("a cleanup preview made by a shell with no client session applies from another such shell", async (t) => {
  const env = makeEnv(t);
  const path = await merged(env, "ABC-30", "n30");
  const id = idOf(await previewCleanup(env.kit(terminal("terminal-41"), { clientSession: null }), { only: null }));
  const done = await applyCleanup(env.kit(terminal("terminal-42"), { clientSession: null }), { id });
  assert.equal(done.exit, 0, done.lines.join("\n"));
  assert.equal(existsSync(path), false);
});

test("a cleanup preview made under one client session is refused under another and applies under its own", async (t) => {
  const env = makeEnv(t);
  const path = await merged(env, "ABC-31", "n31");
  const id = idOf(await previewCleanup(env.kit(SESSION_A), { only: null }));
  const refused = await applyCleanup(env.kit(SESSION_B), { id });
  assert.notEqual(refused.exit, 0);
  assert.match(refused.lines.join("\n"), /another session/);
  assert.equal(existsSync(path), true);
  const done = await applyCleanup(env.kit(SESSION_A), { id });
  assert.equal(done.exit, 0, done.lines.join("\n"));
  assert.equal(existsSync(path), false);
});

test("a commit after the squash, an enqueued merge, a dirty tree and a foreign worktree are never candidates", async (t) => {
  const env = makeEnv(t);
  const later = await merged(env, "ABC-4", "late");
  writeFileSync(join(later, "more.txt"), "m\n");
  sh(later, "add", "-A");
  sh(later, "commit", "-q", "-m", "after the squash");
  const dirty = await merged(env, "ABC-5", "dirty");
  writeFileSync(join(dirty, "scratch.txt"), "s\n");
  const queued = await merged(env, "ABC-6", "queued", { extra: { evidence: { pullFor: async () => ({ state: "enqueued" }) } } });
  const foreign = join(env.base, "foreign");
  sh(env.repo, "worktree", "add", "-q", "-b", "fgn", foreign);
  writeFileSync(join(foreign, "f.txt"), "f\n");
  sh(foreign, "add", "-A");
  sh(foreign, "commit", "-q", "-m", "f");
  sh(env.repo, "merge", "-q", "--no-ff", "-m", "merge fgn", "fgn");
  publish(env.repo);
  const preview = await previewCleanup(env.kit(undefined, { evidence: { pullFor: async ({ branch }) => (branch === "queued" ? { state: "enqueued" } : null) } }), { only: null });
  assert.deepEqual(preview.data.candidates, []);
  const text = preview.lines.join("\n");
  assert.match(text, /not merged/);
  assert.match(text, /dirty: 1 files/);
  assert.match(text, /does not carry the calmer lock reason/);
  for (const path of [later, dirty, queued, foreign]) assert.equal(existsSync(path), true);
});

test("a changed candidate is skipped, the others are removed and the exit is non-zero", async (t) => {
  const env = makeEnv(t);
  const keep = await merged(env, "ABC-7", "k7");
  const go = await merged(env, "ABC-8", "g8");
  const id = idOf(await previewCleanup(env.kit(), { only: null }));
  writeFileSync(join(keep, "new.txt"), "n\n");
  sh(keep, "add", "-A");
  sh(keep, "commit", "-q", "-m", "new commit after the preview");
  const done = await applyCleanup(env.kit(), { id });
  assert.equal(done.exit, 1);
  assert.match(done.lines.join("\n"), /skipped .*k7: it changed after the preview/);
  assert.equal(existsSync(keep), true);
  assert.equal(existsSync(go), false);
});

test("a changed candidate set is refused", async (t) => {
  const env = makeEnv(t);
  const first = await merged(env, "ABC-9", "n9");
  const id = idOf(await previewCleanup(env.kit(), { only: null }));
  const second = await merged(env, "ABC-10", "n10");
  const refused = await applyCleanup(env.kit(), { id });
  assert.equal(refused.exit, 1);
  assert.match(refused.lines[0], /the candidates changed since the preview \(n10 is new\)/);
  assert.equal(existsSync(first) && existsSync(second), true);
  assert.equal((await applyCleanup(env.kit(), { id: "0123456789abcdef" })).exit, 1);
});

test("the id of a preview of another kind is refused and nothing is removed", async (t) => {
  const env = makeEnv(t);
  const path = await merged(env, "ABC-12", "k12");
  const kit = env.kit();
  const round = await buildPreview({
    kind: "pr-round", touches: [{ type: "remote", ref: "reply to thread T1" }], repo: kit.repository.id, session: kit.holder.holder, home: kit.home, now: kit.now(), mask: (text) => text,
    extra: { repo: kit.repository.id, pull: 7, headSha: "a".repeat(40), threads: [], replies: [], reviewers: [], failedRuns: [], steps: [] },
  });
  await writePreview({ atomic: kit.atomic, home: kit.home, preview: round });
  const refused = await applyCleanup(kit, { id: round.id });
  assert.equal(refused.exit, 1);
  assert.match(refused.lines[0], /the preview is refused \(kind\): it is a pr-round preview, not a cleanup preview/);
  assert.equal(existsSync(path), true);
});

test("a prune that loses the compare-and-swap to adopt skips the candidate and the lease stays held", async (t) => {
  const env = makeEnv(t);
  const path = await merged(env, "ABC-11", "r11");
  const id = idOf(await previewCleanup(env.kit(), { only: null }));
  const kit = env.kit();
  let raced = false;
  const chains = { ...kit.chains, append: async (dir, args) => {
    if (args.record.state === "pruning" && !raced) {
      raced = true;
      await adopt(env.kit(SESSION_B), { key: "ABC-11", confirm: true });
    }
    return kit.chains.append(dir, args);
  } };
  const done = await applyCleanup({ ...kit, chains }, { id });
  assert.equal(done.exit, 1);
  assert.match(done.lines.join("\n"), /adopt or work took the lease first/);
  assert.equal(existsSync(path), true);
  assert.equal(branchExists(env, "r11"), true);
  assert.equal(kit.chains.read(kit.chains.dirOf(kit.repository.identity, "ABC-11")).head.session_id, "sess-B");
});

test("a failed removal relocks the worktree and writes the previous state back, and a failed pin keeps the branch", async (t) => {
  const env = makeEnv(t);
  const path = await merged(env, "ABC-12", "f12");
  const id = idOf(await previewCleanup(env.kit(), { only: null }));
  const kit = env.kit();
  const git = { ...kit.git, run: (cwd, args, options) => (args[0] === "worktree" && args[1] === "remove" ? { status: 1, stdout: "", stderr: "boom\n" } : kit.git.run(cwd, args, options)) };
  const done = await applyCleanup({ ...kit, git }, { id });
  assert.equal(done.exit, 1);
  assert.match(done.lines.join("\n"), /removal failed: boom/);
  assert.match(sh(env.repo, "worktree", "list", "--porcelain"), /locked calmer key=ABC-12/);
  assert.equal(kit.chains.read(kit.chains.dirOf(kit.repository.identity, "ABC-12")).head.state, "held");
  const again = await previewCleanup(env.kit(), { only: null });
  const pinless = { ...kit.git, run: (cwd, args, options) => (args[0] === "update-ref" ? { status: 1, stdout: "", stderr: "denied\n" } : kit.git.run(cwd, args, options)) };
  const kept = await applyCleanup({ ...kit, git: pinless }, { id: again.data.previewId });
  assert.equal(kept.exit, 1);
  assert.match(kept.lines.join("\n"), /no pin: denied/);
  assert.equal(branchExists(env, "f12"), true);
  assert.equal(existsSync(path), true);
});

test("pins never overwrite an earlier pin and a and a/b never collide", (t) => {
  const env = makeEnv(t);
  const git = env.kit().git;
  const sha = sh(env.repo, "rev-parse", "HEAD");
  const first = createPin(git, env.repo, { branch: "a", sha, now: env.clock.now });
  const second = createPin(git, env.repo, { branch: "a", sha, now: env.clock.now });
  const nested = createPin(git, env.repo, { branch: "a/b", sha, now: env.clock.now });
  assert.deepEqual([first.ok, second.ok, nested.ok], [true, true, true]);
  assert.notEqual(first.ref, second.ref);
  assert.equal(listPins(git, env.repo, "a").length, 2);
  assert.equal(listPins(git, env.repo, "a/b").length, 1);
});

test("repository hooks and fsmonitor do not run while cleanup inspects or applies", async (t) => {
  const env = makeEnv(t);
  await merged(env, "ABC-13", "h13");
  const marker = join(env.base, "hook-ran");
  const script = join(env.base, "hook.sh");
  writeFileSync(script, `#!/bin/sh\necho ran >> ${marker}\n`);
  chmodSync(script, 0o755);
  sh(env.repo, "config", "core.fsmonitor", script);
  mkdirSync(join(env.repo, ".git/hooks"), { recursive: true });
  for (const name of ["reference-transaction", "post-checkout", "pre-commit"]) {
    writeFileSync(join(env.repo, ".git/hooks", name), `#!/bin/sh\necho ${name} >> ${marker}\n`);
    chmodSync(join(env.repo, ".git/hooks", name), 0o755);
  }
  const id = idOf(await previewCleanup(env.kit(), { only: null }));
  assert.equal((await applyCleanup(env.kit(), { id })).exit, 0);
  assert.equal(existsSync(marker), false);
});

test("state cleanup removes a chain only after thirty days and only after a preview", async (t) => {
  const env = makeEnv(t);
  await work(env.kit(), { key: "ABC-14", branch: "o14" });
  const path = tree(env, "o14");
  const { release } = await import("../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs");
  await release(env.kit(), { key: "ABC-14" });
  sh(env.repo, "worktree", "remove", path);
  sh(env.repo, "branch", "-D", "o14");
  env.clock.now += 10 * 24 * 3600 * 1000;
  const young = await previewCleanup(env.kit(), { only: "state" });
  assert.deepEqual(young.data.chains, []);
  env.clock.now += 30 * 24 * 3600 * 1000;
  const old = await previewCleanup(env.kit(), { only: "state" });
  assert.equal(old.data.chains.length, 1);
  const dir = old.data.chains[0].dir;
  assert.equal(existsSync(join(dir, "1.json")), true);
  const done = await applyCleanup(env.kit(), { id: old.data.previewId });
  assert.equal(done.exit, 0);
  assert.equal(existsSync(join(dir, "1.json")), false);
  assert.equal(readFileSync(join(env.repo, "README.md"), "utf8"), "hello\n");
});

test("a lease that moves after the pruning epoch stops the prune before anything is removed", async (t) => {
  const env = makeEnv(t);
  const path = await merged(env, "ABC-15", "w15");
  const id = idOf(await previewCleanup(env.kit(), { only: null }));
  const kit = env.kit();
  const dir = kit.chains.dirOf(kit.repository.identity, "ABC-15");
  const git = { ...kit.git, run: (cwd, args, options) => {
    const result = kit.git.run(cwd, args, options);
    if (args[0] === "update-ref") {
      const head = kit.chains.read(dir).head;
      const taken = newRecord({ key: "ABC-15", branch: head.branch, path: head.path, commonDir: head.common_dir, epoch: head.epoch + 1, state: "held", client: "omp", sessionId: "sess-B", now: env.clock.now });
      writeFileSync(join(dir, epochFileName(taken.epoch)), encodeRecord(taken));
    }
    return result;
  } };
  const done = await applyCleanup({ ...kit, git }, { id });
  assert.equal(done.exit, 1);
  assert.match(done.lines.join("\n"), /adopt or work took the lease first/);
  assert.equal(existsSync(path), true);
  assert.equal(branchExists(env, "w15"), true);
  assert.match(sh(env.repo, "worktree", "list", "--porcelain"), /locked calmer key=ABC-15/);
  assert.equal(kit.chains.read(dir).head.session_id, "sess-B");
});
