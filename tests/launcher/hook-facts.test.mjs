import assert from "node:assert/strict";
import { test } from "node:test";
import { GATE_REASON } from "../../plugins/calmer/skills/calmer/scripts/core/authority/preview-gate.mjs";
import { SEND_KIND, UPSTREAM_ID } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { release } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { DEFAULT_DEADLINE_MS } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { GIT_READ_LIMIT_MS, GitReadCut } from "../../plugins/calmer/skills/calmer/scripts/clients/hook-git.mjs";
import { judgeWithin } from "../../plugins/calmer/skills/calmer/scripts/clients/hook-process.mjs";
import { DEADLINE_MARGIN_MS } from "../../plugins/calmer/skills/calmer/scripts/clients/hook-providers.mjs";
import { recordingHost } from "./lib/scoped-home.mjs";
import { ASK_ANSWER, CLIENTS, SESSION_A, SESSION_B, WORLD_IDENTITY, allLocks, countingExec, hookWorld, judge, sh, storePreview } from "./lib/hook-world.mjs";
import { SEND_STORED_FIELDS } from "../authority/lib/preview-kit.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";

const ruleOf = (answer) => /^([a-z-]+):/.exec(answer.r ?? "")?.[1] ?? null;
const OWN_PULL = Object.freeze({ kind: "pull-request", headBranch: "feat/x", headRepo: "acme/widgets", baseRepo: "acme/widgets", author: "me", viewer: "me", defaultBranch: "main", headSha: "abc1234def5678", update: null, waitMet: false, checksSucceeded: 1, reviews: [] });
const TERMINAL = /Codex cannot show a question here/;
const SECRETS_OFF = Object.freeze({ guard: Object.freeze({ active: false, until: null }), secrets: Object.freeze({ active: true, until: "2099-01-01T00:00:00.000Z" }) });
const CONTRIBUTION = Object.freeze({ kind: SEND_KIND, repo: UPSTREAM_ID, touches: [{ type: "remote", ref: "push calmer-fix/x" }], extra: { ...SEND_STORED_FIELDS, title: "Fix a typo", body: "One word.", commits: ["abc1234 fix a typo"], diffStat: "1 file changed", redaction: { masked: 0 }, writes: ["push calmer-fix/x"] } });
const isGitRead = ({ tool }) => tool === "git";
const isIdentityRead = ({ args }) => args.includes("--is-inside-work-tree");

const OUTSIDE = Object.freeze({
  "the main checkout": (world) => ({ cwd: world.main }),
  "the lease of another session": () => ({ session: SESSION_B }),
  "a payload without a session id": () => ({ session: { id: undefined } }),
  "a detached head": (world) => (sh(world.worktree, "checkout", "-q", "--detach"), {}),
  "the default branch": (world) => (sh(world.main, "switch", "-q", "-c", "park"), sh(world.worktree, "checkout", "-q", "main"), {}),
  "a repository with no known default branch": (world) => (sh(world.main, "remote", "set-head", "origin", "-d"), sh(world.main, "update-ref", "-d", "refs/remotes/origin/main"), {}),
  "a default branch that only the guess of a name could find": (world) => (sh(world.main, "remote", "set-head", "origin", "-d"), {}),
});

for (const { client, session } of CLIENTS) {
  test(`a scoped commit in the leased worktree of this session is allowed on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    assert.deepEqual(await judge(world, client, "git commit -m x"), { d: "allow" });
    assert.deepEqual(await judge(world, client, `git -C ${world.worktree} commit -m x`), { d: "allow" });
  });

  for (const [place, prepare] of Object.entries(OUTSIDE)) {
    test(`a scoped commit with ${place} is held back on ${client}`, async (t) => {
      const world = await hookWorld(t, { session });
      const answer = await judge(world, client, "git commit -m x", prepare(world));
      assert.equal(answer.d, ASK_ANSWER[client], answer.r);
      assert.equal(ruleOf(answer), "lock-commit");
    });
  }

  test(`a scoped commit after the lease was released is held back on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    assert.equal((await release(world.env.kit(session), { key: "ABC-1" })).exit, 0);
    const answer = await judge(world, client, "git commit -m x");
    assert.equal(answer.d, ASK_ANSWER[client], answer.r);
  });

  test(`a commit aimed at the main checkout by -C is held back on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const answer = await judge(world, client, `git -C ${world.main} commit -m x`);
    assert.equal(answer.d, ASK_ANSWER[client], answer.r);
  });

  test(`a commit aimed at a folder that git cannot read is held back on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const answer = await judge(world, client, `git -C ${world.worktree}/missing commit -m x`);
    assert.equal(answer.d, ASK_ANSWER[client], answer.r);
    assert.equal(ruleOf(answer), "lock-commit");
  });

  test(`a scoped push to a branch that is not the default branch is allowed on ${client}, a push to the default branch is not`, async (t) => {
    const world = await hookWorld(t, { session });
    assert.deepEqual(await judge(world, client, "git push origin feat/x"), { d: "allow" });
    assert.deepEqual(await judge(world, client, "git push origin HEAD"), { d: "allow" });
    for (const command of ["git push origin main", "git push", "git push --all origin"]) {
      const answer = await judge(world, client, command);
      assert.equal(answer.d, ASK_ANSWER[client], `${command}: ${answer.r}`);
    }
  });

  test(`a scoped pull request step on the pull request of the leased branch is allowed on ${client}, and asks from the main checkout`, async (t) => {
    const world = await hookWorld(t, { session });
    const providers = [recordingHost(OWN_PULL).entry];
    assert.deepEqual(await judge(world, client, "gh pr edit 5 --body x", { ports: { providers } }), { d: "allow" });
    const answer = await judge(world, client, "gh pr edit 5 --body x", { cwd: world.main, ports: { providers } });
    assert.equal(answer.d, ASK_ANSWER[client], answer.r);
    assert.equal(ruleOf(answer), "lock-pr-edit");
  });

  test(`git branch -D of the leased branch follows the leased-ref rule on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const refused = await judge(world, client, "git branch -D feat/x");
    assert.equal(refused.d, "deny", refused.r);
    assert.equal(ruleOf(refused), "leased-ref-write");
    assert.match(refused.r, /calmer cleanup/);
    const tip = sh(world.worktree, "rev-parse", "HEAD");
    sh(world.main, "update-ref", `refs/calmer/pruned/feat/x/20261201T060000Z-${tip.slice(0, 7)}`, tip);
    assert.deepEqual(await judge(world, client, "git branch -D feat/x"), { d: "allow" });
  });

  test(`git branch -D of a branch that is not leased and sits on a remote passes on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    sh(world.main, "branch", "old", "main");
    assert.deepEqual(await judge(world, client, "git branch -D old"), { d: "allow" });
  });

  test(`a ref write whose facts cannot be read asks on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const answer = await judge(world, client, `git -C ${world.worktree}/missing branch -D feat/x`);
    assert.equal(answer.d, ASK_ANSWER[client], answer.r);
    assert.equal(ruleOf(answer), "leased-ref-write");
  });

  test(`an apply with no stored preview gets the reason of the gate on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    for (const id of ["0123456789abcdef", "not-an-id"]) {
      const answer = await judge(world, client, `calmer cleanup --apply ${id}`);
      assert.equal(answer.d, "deny", answer.r);
      assert.ok(answer.r.startsWith(GATE_REASON), answer.r);
    }
  });

  test(`an apply with a stored preview of this repository and session is asked on Claude and sent to the terminal on Codex (${client})`, async (t) => {
    const world = await hookWorld(t, { session });
    const preview = await storePreview(world, { session: session.id });
    const answer = await judge(world, client, `calmer cleanup --apply ${preview.id}`);
    assert.equal(answer.d, ASK_ANSWER[client], answer.r);
    if (client === "claude") assert.match(answer.r, new RegExp(`Remove these\\? .*fix/1.*Preview ${preview.id}`));
    else assert.match(answer.r, TERMINAL);
  });

  test(`a stored preview of another session or repository is denied with the reason of the gate on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    for (const patch of [{ session: SESSION_B.id }, { repo: "github.com/acme/other" }]) {
      const preview = await storePreview(world, { session: session.id, ...patch });
      const answer = await judge(world, client, `calmer cleanup --apply ${preview.id}`);
      assert.equal(answer.d, "deny", answer.r);
      assert.ok(answer.r.startsWith(GATE_REASON), answer.r);
    }
  });

  test(`a stored preview that was made in another Calmer home is denied with the reason of the gate on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const preview = await storePreview(world, { session: session.id, boundHome: tmpDir(t, "other-home-") });
    const answer = await judge(world, client, `calmer cleanup --apply ${preview.id}`);
    assert.equal(answer.d, "deny", answer.r);
    assert.ok(answer.r.startsWith(GATE_REASON), answer.r);
  });

  test(`a contribution preview is bound to the upstream repository and is asked, not refused, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const preview = await storePreview(world, { session: session.id, ...CONTRIBUTION });
    const answer = await judge(world, client, `calmer contribute send --apply ${preview.id}`);
    assert.equal(answer.d, ASK_ANSWER[client], answer.r);
    assert.ok(!answer.r.startsWith(GATE_REASON), answer.r);
  });

  test(`a spent deadline leaves no time for a git read, so a scoped commit asks on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const ports = { identity: WORLD_IDENTITY, startedAt: world.env.clock.now - DEFAULT_DEADLINE_MS, deadlineMs: DEFAULT_DEADLINE_MS, switches: SECRETS_OFF };
    const answer = await judge(world, client, "git commit -m x", { ports });
    assert.equal(answer.d, ASK_ANSWER[client], answer.r);
    assert.equal(ruleOf(answer), "lock-commit");
  });

  test(`a git read that times out leaves a scoped commit asking on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const slow = Object.freeze({ ...world.env.exec, run: (tool, args, options) => (args.includes("--symbolic-full-name") ? { status: null, signal: "SIGTERM", stdout: "", stderr: "", error: new Error("spawnSync git ETIMEDOUT") } : world.env.exec.run(tool, args, options)) });
    const answer = await judge(world, client, "git commit -m x", { ports: { exec: slow } });
    assert.equal(answer.d, ASK_ANSWER[client], answer.r);
    assert.equal(ruleOf(answer), "lock-commit");
  });

  test(`every git read of the facts is bounded by a time limit and runs without hooks on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const counted = countingExec(world.env.exec);
    assert.deepEqual(await judge(world, client, "git commit -m x", { ports: { exec: counted.exec } }), { d: "allow" });
    const reads = counted.calls.filter(isGitRead);
    assert.ok(reads.length > 0);
    for (const { args, options } of reads) {
      assert.ok(args.includes("core.fsmonitor=false"), args.join(" "));
      assert.equal(options.timeout, GIT_READ_LIMIT_MS, String(options.timeout));
    }
  });

  test(`a git read gets the time left before the hook deadline minus a margin when that is less than its own cap on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const counted = countingExec(world.env.exec);
    const leftMs = 9000;
    const ports = { exec: counted.exec, startedAt: world.env.clock.now - (DEFAULT_DEADLINE_MS - DEADLINE_MARGIN_MS - leftMs), deadlineMs: DEFAULT_DEADLINE_MS };
    assert.deepEqual(await judge(world, client, "git commit -m x", { ports }), { d: "allow" });
    const reads = counted.calls.filter(isGitRead);
    assert.ok(reads.length > 0);
    for (const { options } of reads) assert.equal(options.timeout, leftMs);
  });

  test(`an identity read that times out fails the hook closed and never judges as a repository that is not set up on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const slow = Object.freeze({ ...world.env.exec, run: (tool, args, options) => (isIdentityRead({ args }) ? { status: null, signal: "SIGTERM", stdout: "", stderr: "", error: { code: "ETIMEDOUT" } } : world.env.exec.run(tool, args, options)) });
    await assert.rejects(judge(world, client, "git commit -m x", { ports: { exec: slow } }), (error) => error instanceof GitReadCut && /ran out of time/.test(error.message));
  });

  test(`a spent deadline leaves no time for the identity read, so the hook fails closed on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const counted = countingExec(world.env.exec);
    const ports = { exec: counted.exec, startedAt: world.env.clock.now - DEFAULT_DEADLINE_MS, deadlineMs: DEFAULT_DEADLINE_MS, switches: SECRETS_OFF };
    await assert.rejects(judge(world, client, "git commit -m x", { ports }), (error) => error instanceof GitReadCut && /no time is left/.test(error.message));
    assert.deepEqual(counted.calls.filter(isIdentityRead), []);
  });
}

test("a git read that was cut gives the late answer of the hook, and any other failure still rejects", async () => {
  const late = { d: "ask", r: "too slow" };
  const farAway = Date.now() + 60_000;
  const answer = await judgeWithin(Promise.reject(new GitReadCut("cut")), farAway, late).catch((error) => ({ rejected: error.message }));
  assert.deepEqual(answer, late);
  await assert.rejects(judgeWithin(Promise.reject(new Error("other")), farAway, late), /other/);
});

test("a call that no lock judges starts no git read for facts", async (t) => {
  const world = await hookWorld(t);
  const counted = countingExec(world.env.exec);
  for (const command of ["ls", "git status", "git branch --list"]) assert.deepEqual(await judge(world, "claude", command, { ports: { exec: counted.exec } }), { d: "allow" });
  const reads = counted.calls.filter(({ args }) => args.includes("symbolic-ref") || args.includes("--symbolic-full-name") || args.includes("for-each-ref"));
  assert.deepEqual(reads, []);
});

test("facts that the caller hands in are used as given", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("scoped") });
  const gitFacts = () => ({ branch: "feat/y", defaultBranch: "main", leased: true, detached: false });
  assert.deepEqual(await judge(world, "claude", "git commit -m x", { cwd: world.main, ports: { gitFacts } }), { d: "allow" });
});

test("the lease of a session that never leased a worktree gives no scope", async (t) => {
  const world = await hookWorld(t, { session: SESSION_A });
  const answer = await judge(world, "claude", "git commit -m x", { session: { ...SESSION_B, client: "claude" } });
  assert.equal(answer.d, "ask", answer.r);
});

test("a branch that another session leased is protected from branch -D", async (t) => {
  const world = await hookWorld(t);
  await world.env.lease(SESSION_B, "ABC-2", "feat/y");
  const answer = await judge(world, "claude", "git branch -D feat/y");
  assert.equal(answer.d, "deny", answer.r);
  assert.equal(ruleOf(answer), "leased-ref-write");
});

test("a released lease keeps its branch protected while a commit is on no remote, and lets it go after", async (t) => {
  const world = await hookWorld(t);
  assert.equal((await release(world.env.kit(SESSION_A), { key: "ABC-1" })).exit, 0);
  assert.deepEqual(await judge(world, "claude", "git branch -D feat/x"), { d: "allow" });
  sh(world.worktree, "commit", "-q", "--allow-empty", "-m", "local work");
  const answer = await judge(world, "claude", "git branch -D feat/x");
  assert.equal(answer.d, "deny", answer.r);
  assert.equal(ruleOf(answer), "leased-ref-write");
});
