import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ExecRefused } from "../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { git } from "../worktrees/lib/env.mjs";
import { CALLERS, allLocks, judgeFrom, targetWorld } from "./lib/target-world.mjs";

const UPSTREAM = "ctxr-dev/calmer";
const NEVER = /setting for it is Never/;
const TERMINAL = /yourself in a terminal\.$/;
const ASK_ANSWERS = Object.freeze({ claude: "ask", codex: "deny", omp: "deny" });

const BARE_WRITES = Object.freeze([
  ["pr create", "gh pr create --title x --body y --head alex:fix/x"],
  ["pr merge", "gh pr merge 7"],
  ["pr merge --auto", "gh pr merge 7 --auto"],
  ["pr close", "gh pr close 7"],
  ["pr comment", "gh pr comment 7 --body hi"],
  ["pr review", "gh pr review 7 --comment --body hi"],
  ["pr edit", "gh pr edit 7 --title x"],
  ["GH_HOST prefix", "GH_HOST=github.com gh pr close 7"],
  ["env wrapper", "env FOO=1 gh pr close 7"],
]);

const READS = Object.freeze(["gh pr view 7", "gh pr list", "gh pr diff 7", "gh pr checks 7", "gh issue list", "gh repo view"]);

function cloneOf(t, remotes, { worktree = false, resolved = {} } = {}) {
  const dir = join(tmpDir(t, "folder-"), "clone");
  mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q", "-b", "trunk");
  git(dir, "commit", "-q", "--allow-empty", "-m", "base");
  for (const [name, url] of Object.entries(remotes)) git(dir, "remote", "add", name, url);
  for (const [name, value] of Object.entries(resolved)) git(dir, "config", `remote.${name}.gh-resolved`, value);
  if (!worktree) return dir;
  const linked = join(tmpDir(t, "linked-"), "fix-x");
  git(dir, "worktree", "add", "-q", "-b", "fix/x", linked);
  return linked;
}

const upstreamUrl = `https://github.com/${UPSTREAM}.git`;

async function assertVerdicts(world, forms, cwd, expected, label) {
  for (const [name, text] of forms) {
    for (const caller of CALLERS) {
      const verdict = await judgeFrom(world, caller, text, cwd);
      const want = typeof expected === "function" ? expected(caller) : expected;
      assert.equal(verdict.d, want, `${label}: ${caller.client}: ${name}`);
      if (want !== "allow" && caller.client !== "claude") assert.match(verdict.r, TERMINAL, `${label}: ${caller.client}: ${name}`);
    }
  }
}

const asked = (caller) => ASK_ANSWERS[caller.client];

test("a bare raw pull request write from the managed clone of the upstream asks when the user has no lock for it", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  await assertVerdicts(world, BARE_WRITES, cloneOf(t, { origin: upstreamUrl }), asked, "clone");
});

test("a bare raw pull request write from a worktree of the managed clone asks", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  await assertVerdicts(world, BARE_WRITES, cloneOf(t, { origin: upstreamUrl }, { worktree: true }), asked, "worktree");
});

test("a bare raw write is never judged looser than a global Never", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask"), globals: { pr: "never", merge: "never", auto_merge: "never" } });
  for (const cwd of [cloneOf(t, { origin: upstreamUrl }), cloneOf(t, { origin: upstreamUrl }, { worktree: true })]) {
    for (const [name, text] of BARE_WRITES) {
      for (const caller of CALLERS) {
        const verdict = await judgeFrom(world, caller, text, cwd);
        assert.equal(verdict.d, "deny", `${caller.client}: ${name}`);
        assert.match(verdict.r, NEVER, `${caller.client}: ${name}`);
      }
    }
  }
});

test("gh picks the upstream remote before origin, so a fork origin with an upstream remote asks", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  const remotes = { origin: "https://github.com/alex/calmer.git", upstream: upstreamUrl };
  await assertVerdicts(world, BARE_WRITES, cloneOf(t, remotes), asked, "fork origin");
  await assertVerdicts(world, BARE_WRITES, cloneOf(t, remotes, { worktree: true }), asked, "fork origin worktree");
});

test("the managed clone with its fork remote still asks", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  const remotes = { origin: upstreamUrl, fork: "https://github.com/alex/calmer.git" };
  await assertVerdicts(world, BARE_WRITES, cloneOf(t, remotes, { worktree: true }), asked, "managed clone with fork");
});

test("every spelling of the upstream remote address is the upstream", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  const spellings = [`git@github.com:${UPSTREAM}.git`, `ssh://git@github.com/${UPSTREAM}`, `https://github.com/${UPSTREAM}`, `https://GitHub.com/CTXR-dev/Calmer.git`, `https://user:token@github.com/${UPSTREAM}.git`, `https://www.github.com/${UPSTREAM}.git`, `ssh://git@ssh.github.com:443/${UPSTREAM}.git`, `git@ssh.github.com:${UPSTREAM}.git`];
  for (const url of spellings) await assertVerdicts(world, [BARE_WRITES[1]], cloneOf(t, { origin: url }), asked, url);
});

test("gh repo set-default decides: a default that is the upstream asks, a default that is another repository does not", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  const mine = "https://github.com/alex/calmer.git";
  const towardUpstream = cloneOf(t, { origin: mine, other: upstreamUrl }, { resolved: { other: "base" } });
  await assertVerdicts(world, BARE_WRITES, towardUpstream, asked, "default is the upstream remote");
  const named = cloneOf(t, { origin: mine }, { resolved: { origin: UPSTREAM } });
  await assertVerdicts(world, BARE_WRITES, named, asked, "default names the upstream");
  const awayFromUpstream = cloneOf(t, { origin: upstreamUrl, fork: mine }, { resolved: { fork: "base", origin: "other" } });
  await assertVerdicts(world, BARE_WRITES, awayFromUpstream, "allow", "default is the fork");
  const namedAway = cloneOf(t, { origin: upstreamUrl }, { resolved: { origin: "alex/calmer" } });
  await assertVerdicts(world, BARE_WRITES, namedAway, "allow", "default names the fork");
});

test("a bare write from a clone of another repository is judged as before", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  for (const cwd of [world.other, world.plain, cloneOf(t, { origin: "https://github.com/alex/calmer.git" }), cloneOf(t, { origin: `https://ghe.example.com/${UPSTREAM}.git` })]) {
    await assertVerdicts(world, BARE_WRITES, cwd, "allow", cwd);
  }
});

test("a bare read from the managed clone is allowed", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  await assertVerdicts(world, READS.map((text) => [text, text]), cloneOf(t, { origin: upstreamUrl }), "allow", "read");
});

test("a named repository still decides over the folder", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  const cwd = cloneOf(t, { origin: upstreamUrl });
  await assertVerdicts(world, [["other repository", "gh pr merge 7 -R someone/else"]], cwd, "allow", "named");
});

test("a set-up upstream is judged by its own layer from its clone", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("never"), siblings: { [`github.com/${UPSTREAM}`]: allLocks("scoped") } });
  for (const caller of CALLERS) {
    const verdict = await judgeFrom(world, caller, "gh pr create --title x --body y --head alex:fix/x", cloneOf(t, { origin: upstreamUrl }));
    assert.equal(verdict.d, ASK_ANSWERS[caller.client], caller.client);
    assert.doesNotMatch(verdict.r, NEVER, caller.client);
  }
});

test("a remote that fetches from another repository but pushes to the upstream is the upstream", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  const cwd = cloneOf(t, { origin: "https://github.com/alex/calmer.git" });
  git(cwd, "remote", "set-url", "--push", "origin", upstreamUrl);
  await assertVerdicts(world, BARE_WRITES, cwd, asked, "push address");
});

test("a folder whose remotes cannot be read is judged by the defaults", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  const exec = { ...world.env.exec, run: (tool, args, options) => { if (args.includes("remote")) throw new Error("no remotes today"); return world.env.exec.run(tool, args, options); } };
  for (const [name, text] of BARE_WRITES) {
    for (const caller of CALLERS) assert.equal((await judgeFrom(world, caller, text, world.other, { exec })).d, ASK_ANSWERS[caller.client], `${caller.client}: ${name}`);
  }
});

test("a folder read that the exec port refuses is judged like the read of the identity, by the session folder", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  const exec = { ...world.env.exec, run: () => { throw new ExecRefused("there is no recorded git: run calmer doctor"); } };
  for (const [name, text] of BARE_WRITES) {
    for (const caller of CALLERS) assert.equal((await judgeFrom(world, caller, text, world.other, { exec })).d, "allow", `${caller.client}: ${name}`);
  }
});

test("a git call from the managed clone is not judged by its remotes", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  const cwd = cloneOf(t, { origin: upstreamUrl });
  for (const caller of CALLERS) assert.equal((await judgeFrom(world, caller, "git commit -m x", cwd)).d, "allow", caller.client);
});

test("a bare write from a fork clone keeps the stricter layer of the fork when the upstream is set up looser", async (t) => {
  const siblings = { "github.com/alex/calmer": allLocks("never"), [`github.com/${UPSTREAM}`]: allLocks("ask") };
  const world = await targetWorld(t, { permissions: allLocks("ask"), siblings });
  const cwd = cloneOf(t, { origin: "https://github.com/alex/calmer.git", upstream: upstreamUrl });
  for (const caller of CALLERS) {
    const verdict = await judgeFrom(world, caller, BARE_WRITES[0][1], cwd);
    assert.equal(verdict.d, "deny", caller.client);
    assert.match(verdict.r, NEVER, caller.client);
  }
});
