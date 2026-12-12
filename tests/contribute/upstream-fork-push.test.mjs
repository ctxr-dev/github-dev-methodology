import assert from "node:assert/strict";
import { test } from "node:test";
import { CLASSIC, FORK, UPSTREAM, gitWorld, ownRepo, upstreamWorld, writesOf } from "./lib/upstream-world.mjs";

const BRANCH = "fix/1-x";
const refused = (reason) => ({ code: "upstream_refused", reason });

async function readyFork(t, options = {}) {
  const world = upstreamWorld(t, options);
  const repo = gitWorld(t);
  await world.upstream.fork();
  return { ...world, ...repo, sha: repo.commit("a.txt") };
}

test("the fork is made once under the viewer with the default branch only, and a rerun reuses it", async (t) => {
  const { upstream, fake } = upstreamWorld(t);
  assert.deepEqual(await upstream.fork(), { repo: FORK, url: `https://github.com/${FORK}`, created: true });
  assert.deepEqual(await upstream.fork(), { repo: FORK, url: `https://github.com/${FORK}`, created: false });
  const posts = writesOf(fake);
  assert.deepEqual(posts.map((entry) => [entry.method, entry.path, entry.body]), [["POST", `/repos/${UPSTREAM}/forks`, { default_branch_only: true }]]);
});

test("the fork waits for the answer of a fork that is not ready, within a bound", async (t) => {
  const slow = upstreamWorld(t, { contrib: { forkReadyAfterReads: 2 } });
  assert.equal((await slow.upstream.fork()).created, true);
  assert.deepEqual(slow.sleeps, [5, 5]);
  const never = upstreamWorld(t, { contrib: { forkReadyAfterReads: 99 } });
  await assert.rejects(never.upstream.fork(), refused("fork_not_ready"));
  assert.equal(never.sleeps.length, 3);
});

test("a name taken by a repository that is not a fork is refused before any write", async (t) => {
  const { upstream, fake } = upstreamWorld(t, { extraRepos: [ownRepo(FORK)] });
  await assert.rejects(upstream.fork(), refused("fork_name_taken"));
  assert.deepEqual(writesOf(fake), []);
});

test("a fork of another parent is refused by the fork call", async (t) => {
  const { upstream } = upstreamWorld(t, { extraRepos: [ownRepo("bob/other"), ownRepo(FORK, { fork: true, parent: "bob/other" })] });
  await assert.rejects(upstream.fork(), refused("fork_parent"));
});

test("a repository that cannot be forked is refused with its own reason", async (t) => {
  const { upstream } = upstreamWorld(t, { contrib: { forkingDisabled: true } });
  await assert.rejects(upstream.fork(), refused("forking_blocked"));
});

test("a push puts the previewed commit on the branch of the fork with one plain command, and a rerun pushes nothing", async (t) => {
  const { upstream, clone, sha, forkRefs, gitCalls } = await readyFork(t);
  const first = await upstream.push({ dir: clone, branch: BRANCH, sha }).catch((error) => error);
  const [{ args, options }] = gitCalls().filter((call) => call.args.includes("push"));
  assert.deepEqual(args, ["-C", clone, "-c", "credential.helper=", "-c", "credential.helper=!'/opt/gh' auth git-credential", "push", "--porcelain", "fork", `${sha}:refs/heads/${BRANCH}`]);
  assert.equal(options.env.GIT_TERMINAL_PROMPT, "0");
  assert.deepEqual(first, { repo: FORK, branch: BRANCH, sha, pushed: true });
  assert.equal(forkRefs(), `refs/heads/${BRANCH} ${sha}`);
  assert.deepEqual(await upstream.push({ dir: clone, branch: BRANCH, sha }), { repo: FORK, branch: BRANCH, sha, pushed: false });
  assert.equal(gitCalls().filter((call) => call.args.includes("push")).length, 2);
  assert.equal(gitCalls().filter((call) => call.args.includes("add") && call.args.includes("remote")).length, 1);
});

test("no push of the adapter forces, skips a hook or names an unlisted remote", async (t) => {
  const { upstream, clone, sha, gitCalls } = await readyFork(t);
  const outcome = await upstream.push({ dir: clone, branch: BRANCH, sha }).catch((error) => error);
  const words = gitCalls().flatMap((call) => call.args);
  for (const banned of ["--force", "-f", "--force-with-lease", "--no-verify", "origin", "--mirror", "--delete"]) assert.equal(words.includes(banned), false, banned);
  assert.equal(words.some((word) => word.startsWith("+")), false);
  assert.deepEqual(outcome, { repo: FORK, branch: BRANCH, sha, pushed: true });
});

test("a push waits for a fork that is not ready yet, then pushes", async (t) => {
  const world = upstreamWorld(t, { extraRepos: [ownRepo(FORK, { fork: true, parent: UPSTREAM, readyAfterReads: 2 })] });
  const repo = gitWorld(t);
  const sha = repo.commit("a.txt");
  assert.equal((await world.upstream.push({ dir: repo.clone, branch: BRANCH, sha })).pushed, true);
  assert.deepEqual(world.sleeps, [5, 5]);
  assert.equal(repo.forkRefs(), `refs/heads/${BRANCH} ${sha}`);
});

test("a branch that is ahead at the fork stops the push and is not forced", async (t) => {
  const { upstream, clone, sha, commit, git, forkRefs } = await readyFork(t);
  await upstream.push({ dir: clone, branch: BRANCH, sha });
  git("checkout", "-q", "-b", "other");
  const ahead = commit("other.txt");
  git("push", "-q", "fork", `${ahead}:refs/heads/${BRANCH}`);
  git("checkout", "-q", "main");
  const next = commit("b.txt");
  await assert.rejects(upstream.push({ dir: clone, branch: BRANCH, sha: next }), refused("push_rejected"));
  assert.equal(forkRefs(), `refs/heads/${BRANCH} ${ahead}`);
});

test("a push to the default branch of the fork is refused before any git push", async (t) => {
  const { upstream, clone, sha, gitCalls, forkRefs } = await readyFork(t);
  await assert.rejects(upstream.push({ dir: clone, branch: "main", sha }), refused("push_default_branch"));
  assert.equal(gitCalls().some((call) => call.args.includes("push")), false);
  assert.equal(forkRefs(), "");
});

test("a fork of another parent or one that never gets ready is refused before any git push", async (t) => {
  const other = upstreamWorld(t, { extraRepos: [ownRepo("bob/other"), ownRepo(FORK, { fork: true, parent: "bob/other" })] });
  const repo = gitWorld(t);
  await assert.rejects(other.upstream.push({ dir: repo.clone, branch: BRANCH, sha: repo.commit("a.txt") }), refused("fork_parent"));
  const missing = upstreamWorld(t);
  await assert.rejects(missing.upstream.push({ dir: repo.clone, branch: BRANCH, sha: repo.commit("b.txt") }), refused("fork_not_ready"));
  for (const world of [other, missing]) assert.equal(world.gitCalls().some((call) => call.args.includes("push")), false);
  assert.equal(repo.forkRefs(), "");
});

test("a fork remote that names another repository, or has its own push address, is refused", async (t) => {
  const { upstream, clone, sha, git, gitCalls, forkRefs } = await readyFork(t);
  git("remote", "add", "fork", "https://github.com/mallory/calmer.git");
  await assert.rejects(upstream.push({ dir: clone, branch: BRANCH, sha }), refused("remote_mismatch"));
  git("remote", "set-url", "fork", `https://github.com/${FORK}.git`);
  git("remote", "set-url", "--push", "fork", "https://github.com/mallory/calmer.git");
  await assert.rejects(upstream.push({ dir: clone, branch: BRANCH, sha }), refused("remote_mismatch"));
  assert.equal(gitCalls().some((call) => call.args.includes("push")), false);
  assert.equal(forkRefs(), "");
});

test("a push that git refuses for another reason says so in one line", async (t) => {
  const { upstream, clone, forkRefs } = await readyFork(t);
  await assert.rejects(upstream.push({ dir: clone, branch: BRANCH, sha: "0".repeat(40) }), (error) => error.reason === "push_failed" && !error.message.includes("\n") && error.message.startsWith("calmer: "));
  assert.equal(forkRefs(), "");
});

test("a branch, a sha or a folder that could change the command is a type error with no call", async (t) => {
  const { upstream, clone, sha, gitCalls } = await readyFork(t);
  const before = gitCalls().length;
  for (const branch of ["--upload-pack=x", "--force", "-f", "-x", "a b", "x..y", "a:b", "+x", "x/", "x.lock", "", "/x", "x//y"]) await assert.rejects(upstream.push({ dir: clone, branch, sha }), TypeError, branch);
  for (const bad of ["abc", sha.slice(0, 7), sha.slice(0, 39), `${sha}0`, "g".repeat(40), `${sha};x`, "-n"]) await assert.rejects(upstream.push({ dir: clone, branch: BRANCH, sha: bad }), TypeError, bad);
  for (const dir of ["", "relative/dir", "--git-dir=x"]) await assert.rejects(upstream.push({ dir, branch: BRANCH, sha }), TypeError, dir);
  assert.equal(gitCalls().length, before);
});

test("the token is never put on a command line", async (t) => {
  const { upstream, clone, sha, exec } = await readyFork(t, { token: CLASSIC });
  await upstream.push({ dir: clone, branch: BRANCH, sha });
  assert.equal(exec.calls.some((call) => call.args.join(" ").includes(CLASSIC)), false);
});

test("a fork whose default branch is not named is refused before any git push, so the default branch is never touched", async (t) => {
  for (const named of [undefined, null, "", 7]) {
    const { upstream, fake, clone, sha, gitCalls, forkRefs } = await readyFork(t);
    fake.update((world) => {
      world.repos[FORK].default_branch = named;
    });
    await assert.rejects(upstream.push({ dir: clone, branch: "main", sha }), refused("fork_not_ready"));
    assert.equal(gitCalls().some((call) => call.args.includes("push")), false);
    assert.equal(forkRefs(), "");
  }
});
