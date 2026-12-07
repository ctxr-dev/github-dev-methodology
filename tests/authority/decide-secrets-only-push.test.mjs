import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { decideSecretsOnly } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
import { gitIn } from "../seams/lib/repo.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { contextOf } from "./lib/decide-kit.mjs";
import { outboundOf } from "./lib/send-kit.mjs";

const NAMED = "calmer contribute send --apply";
const ALLOWED = { decision: "allow", reason: "", rule: null, findings: [] };
const PUSHES = ["git push origin HEAD", "git push", "git push fork HEAD:refs/heads/x", "bash -c 'git push origin HEAD'", "env GIT_TERMINAL_PROMPT=0 git push"];

const exec = {
  run: (tool, args, { cwd }) => {
    const done = spawnSync(tool, args, { cwd, encoding: "utf8" });
    return { status: done.status, stdout: done.stdout ?? "" };
  },
};

function world(t) {
  const home = realpathSync(tmpDir(t, "ps-home-"));
  const clone = join(home, "clones/github.com/ctxr-dev/calmer");
  mkdirSync(clone, { recursive: true });
  gitIn(clone, "init", "-q", "-b", "main");
  const own = tmpDir(t, "ps-own-");
  gitIn(own, "init", "-q", "-b", "main");
  return { home, clone, own };
}

const contextAt = (w, cwd, extra = {}) => contextOf({ cwd, exec, protectedFacts: { calmerHome: w.home }, ...extra });
const scanned = () => ({ outbound: outboundOf({ kind: "clean" }) });

test("while the guard is paused a plain push from a managed clone is denied by the plain-push rule, in every form of the call", async (t) => {
  const w = world(t);
  for (const text of PUSHES) {
    const result = await decideSecretsOnly(text, contextAt(w, w.clone, scanned()));
    assert.deepEqual([result.decision, result.rule], ["deny", "plain-push"], text);
    assert.ok(result.reason.includes(NAMED), result.reason);
  }
});

test("while the guard is paused a push from any other repository is judged as before", async (t) => {
  const w = world(t);
  for (const text of PUSHES) assert.deepEqual(await decideSecretsOnly(text, contextAt(w, w.own, scanned())), ALLOWED, text);
});

test("a push from a managed clone is denied with no scan function too, so the secrets switch does not lift it", async (t) => {
  const w = world(t);
  for (const text of PUSHES) {
    const result = await decideSecretsOnly(text, contextAt(w, w.clone));
    assert.deepEqual([result.decision, result.rule], ["deny", "plain-push"], text);
  }
  assert.deepEqual(await decideSecretsOnly("git push origin HEAD", contextAt(w, w.own)), ALLOWED);
  assert.deepEqual(await decideSecretsOnly("git status", contextAt(w, w.clone)), ALLOWED);
});

test("a push that names a fork the facts hold is denied from any repository while the guard is paused", async (t) => {
  const w = world(t);
  const contributeFacts = () => ({ anyClone: true, managedClone: false, targetsFork: (operands) => operands.includes("fork") });
  const result = await decideSecretsOnly("git push fork HEAD", contextAt(w, w.own, { contributeFacts, ...scanned() }));
  assert.deepEqual([result.decision, result.rule], ["deny", "plain-push"]);
});

test("a fact that cannot be read denies the push, and a context with no exec port judges no push", async (t) => {
  const w = world(t);
  const contributeFacts = () => {
    throw new Error("no git");
  };
  const denied = await decideSecretsOnly("git push origin HEAD", contextAt(w, w.own, { contributeFacts, ...scanned() }));
  assert.deepEqual([denied.decision, denied.rule], ["deny", "plain-push"]);
  assert.deepEqual(await decideSecretsOnly("git push origin HEAD", contextOf({ cwd: w.clone, ...scanned() })), ALLOWED);
});
