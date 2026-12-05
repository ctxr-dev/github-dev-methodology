import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { contributeFacts, identityOf } from "../../plugins/calmer/skills/calmer/scripts/core/authority/contribute-facts.mjs";
import { productionContext } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide-defaults.mjs";
import { createDecider } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide-engine.mjs";
import * as deny from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-deny.mjs";
import * as lock from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-lock.mjs";
import { gitIn, makeRepo } from "../seams/lib/repo.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { contextOf, withPermissions } from "./lib/decide-kit.mjs";
import { CLIENTS } from "./lib/send-kit.mjs";

const decide = createDecider([deny, lock]);
const NAMED = "calmer contribute send --apply";
const FORK = "github.com/alex/calmer";
const git = (args, cwd) => {
  const done = spawnSync("git", args, { cwd, encoding: "utf8" });
  return { status: done.status, stdout: done.stdout ?? "" };
};

function world(t) {
  const home = realpathSync(tmpDir(t, "ct-home-"));
  const clonePath = join(home, "clones/github.com/ctxr-dev/calmer");
  mkdirSync(clonePath, { recursive: true });
  gitIn(clonePath, "init", "-q", "-b", "main");
  gitIn(clonePath, "remote", "add", "origin", "https://github.com/ctxr-dev/calmer.git");
  gitIn(clonePath, "remote", "add", "fork", "https://github.com/alex/calmer.git");
  gitIn(clonePath, "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "base");
  const worktree = join(home, "worktrees/github.com/ctxr-dev/calmer/fix-x");
  mkdirSync(join(home, "worktrees/github.com/ctxr-dev/calmer"), { recursive: true });
  gitIn(clonePath, "worktree", "add", "-q", "-b", "fix/x", worktree);
  const own = makeRepo(t, { "a.txt": "a\n" });
  gitIn(own, "remote", "add", "origin", "https://github.com/alex/own-project.git");
  const ownWorktree = join(tmpDir(t, "ct-own-wt-"), "wt");
  gitIn(own, "worktree", "add", "-q", "-b", "feat/y", ownWorktree);
  const secondClone = tmpDir(t, "ct-second-");
  gitIn(secondClone, "init", "-q", "-b", "main");
  gitIn(secondClone, "remote", "add", "origin", "git@github.com:Alex/Calmer.git");
  const otherFork = tmpDir(t, "ct-other-");
  gitIn(otherFork, "init", "-q", "-b", "main");
  gitIn(otherFork, "remote", "add", "origin", "https://github.com/alex/other.git");
  return { home, clonePath, worktree, own, ownWorktree, secondClone, otherFork };
}

function contextAt(cwd, home, extra = {}) {
  const facts = contributeFacts({ git, cwd, calmerHome: home, realpath: realpathSync, forkIdentities: () => new Set([FORK]) });
  return contextOf({ cwd, contributeFacts: facts, ...extra });
}

const verdict = (text, context) => decide(text, context);
const denied = async (text, context) => {
  const result = await verdict(text, context);
  assert.equal(result.decision, "deny", text);
  assert.equal(result.rule, "plain-push", text);
  assert.ok(result.reason.includes(NAMED), result.reason);
  return result;
};

test("a plain push in the managed clone is denied with a reason that names send --apply", async (t) => {
  const w = world(t);
  await denied("git push fork HEAD", contextAt(w.clonePath, w.home));
  await denied("git push origin main", contextAt(w.clonePath, w.home));
  await denied("git push", contextAt(w.clonePath, w.home));
});

test("a plain push in a contribution worktree is denied, by cwd and by git -C", async (t) => {
  const w = world(t);
  await denied("git push fork HEAD", contextAt(w.worktree, w.home));
  await denied(`git -C ${w.worktree} push fork HEAD`, contextAt(w.own, w.home));
  await denied(`git -C ${w.clonePath} push fork HEAD`, contextAt(w.own, w.home));
});

test("the deny is keyed on the git common dir, so a worktree of the clone outside the clone folder is denied too", async (t) => {
  const w = world(t);
  const elsewhere = join(tmpDir(t, "ct-wt-out-"), "wt");
  gitIn(w.clonePath, "worktree", "add", "-q", "-b", "fix/z", elsewhere);
  await denied("git push fork HEAD", contextAt(elsewhere, w.home));
});

test("a worktree of the managed clone is denied by its git common dir alone, with no fork identity held", async (t) => {
  const w = world(t);
  const withoutForkIdentity = (cwd) => contextOf({ cwd, contributeFacts: contributeFacts({ git, cwd, calmerHome: w.home, realpath: realpathSync, forkIdentities: () => new Set() }) });
  await denied("git push origin HEAD", withoutForkIdentity(w.worktree));
  await denied("git push", withoutForkIdentity(w.worktree));
});

test("a GIT_ word in front of the push changes nothing", async (t) => {
  const w = world(t);
  const result = await verdict("GIT_AUTHOR_NAME=x git push fork HEAD", contextAt(w.worktree, w.home));
  assert.equal(result.decision, "deny");
  assert.ok(result.reason.includes(NAMED), result.reason);
});

test("the deny holds under every permission value, every client and an unset repository", async (t) => {
  const w = world(t);
  for (const value of ["ask", "scoped", "never", "autonomous"]) {
    for (const client of CLIENTS) {
      await denied("git push fork HEAD", contextAt(w.worktree, w.home, { permissions: withPermissions(value), client: client.client, cap: client.cap }));
    }
  }
  await denied("git push fork HEAD", contextAt(w.worktree, w.home, { setUp: false, permissions: {} }));
});

test("a push from a worktree of another repository is judged as before", async (t) => {
  const w = world(t);
  for (const cwd of [w.own, w.ownWorktree]) {
    const result = await verdict("git push origin feat/y", contextAt(cwd, w.home, { permissions: withPermissions("ask") }));
    assert.notEqual(result.rule, "plain-push");
    assert.equal(result.findings.some((entry) => entry.rule === "plain-push"), false);
  }
});

test("a command other than push in the managed clone is not denied by this rule", async (t) => {
  const w = world(t);
  for (const text of ["git status", "git fetch origin", "git log -1", "git commit -m 'x'"]) {
    const result = await verdict(text, contextAt(w.worktree, w.home));
    assert.equal(result.findings.some((entry) => entry.rule === "plain-push"), false, text);
  }
});

test("a second clone of the fork made elsewhere is denied by the identity of its push url", async (t) => {
  const w = world(t);
  await denied("git push origin HEAD", contextAt(w.secondClone, w.home));
  await denied("git push", contextAt(w.secondClone, w.home));
});

test("a push to the url of the fork from any repository is denied", async (t) => {
  const w = world(t);
  await denied("git push https://github.com/alex/calmer.git HEAD", contextAt(w.own, w.home));
  await denied("git push git@github.com:alex/calmer.git HEAD", contextAt(w.own, w.home));
});

test("a clone of another repository is judged as before", async (t) => {
  const w = world(t);
  const result = await verdict("git push origin HEAD", contextAt(w.otherFork, w.home));
  assert.equal(result.findings.some((entry) => entry.rule === "plain-push"), false);
});

test("a -C directory that the shell expands is reported while a managed clone exists, and not when none exists", async (t) => {
  const w = world(t);
  const empty = realpathSync(tmpDir(t, "ct-empty-"));
  for (const call of ["git -C $X push fork HEAD", 'git -C "$HOME/x" push fork HEAD', "git -C ~/x push fork HEAD"]) {
    const found = await verdict(call, contextAt(w.own, w.home));
    assert.equal(found.decision, "deny", call);
    assert.ok(found.findings.some((entry) => entry.rule === "plain-push" && entry.reason.includes(NAMED)), call);
    const result = await verdict(call, contextAt(w.own, empty));
    assert.equal(result.findings.some((entry) => entry.rule === "plain-push"), false, call);
  }
});

test("without the facts the row is silent, and a thrown fact fails closed", async (t) => {
  const w = world(t);
  const silent = await verdict("git push fork HEAD", contextOf({ cwd: w.worktree }));
  assert.equal(silent.findings.some((entry) => entry.rule === "plain-push"), false);
  const broken = contextOf({ cwd: w.worktree, contributeFacts: () => { throw new Error("no git"); } });
  const result = await verdict("git push fork HEAD", broken);
  assert.equal(result.decision, "deny");
  assert.equal(result.rule, "plain-push");
});

test("the identity of a push url is host, owner and repository in lower case, whatever the form", () => {
  const forms = ["https://github.com/Alex/Calmer.git", "https://token@github.com/alex/calmer", "git@github.com:alex/calmer.git", "ssh://git@GitHub.com/alex/calmer.git/", "https://github.com/alex/calmer/"];
  for (const form of forms) assert.equal(identityOf(form), FORK, form);
  assert.equal(identityOf("/some/local/path"), null);
  assert.equal(identityOf(""), null);
});

test("the facts read the common dir with git and compare the real path", (t) => {
  const w = world(t);
  const factsOf = (cwd) => contributeFacts({ git, cwd, calmerHome: w.home, realpath: realpathSync, forkIdentities: () => new Set() })([]);
  assert.equal(factsOf(w.clonePath).managedClone, true);
  assert.equal(factsOf(w.worktree).managedClone, true);
  assert.equal(factsOf(w.own).managedClone, false);
  assert.equal(factsOf(tmpDir(t, "ct-nogit-")).managedClone, false);
});

test("a repository that git cannot read is not a managed clone", (t) => {
  const facts = contributeFacts({ git: () => ({ status: 128, stdout: "" }), cwd: "/work", calmerHome: "/home/calmer", realpath: (path) => path, forkIdentities: () => new Set() })([]);
  assert.equal(facts.managedClone, false);
  assert.equal(facts.targetsFork([]), false);
  assert.equal(facts.anyClone, false);
});

test("the production context builds the facts from the exec port, and builds none without it", (t) => {
  const w = world(t);
  const calls = [];
  const exec = { run: (tool, args, { cwd }) => (calls.push(tool), git(args, cwd)) };
  const protectedFacts = { calmerHome: w.home, account: w.home, realpath: realpathSync };
  const built = productionContext({ protectedFacts, exec, cwd: w.worktree });
  assert.equal(built.contributeFacts([]).managedClone, true);
  assert.ok(calls.length > 0 && calls.every((tool) => tool === "git"));
  assert.equal(productionContext({ protectedFacts, cwd: w.worktree }).contributeFacts, undefined);
});
