import assert from "node:assert/strict";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { SESSION_A, fenceEnv } from "./lib/fence-env.mjs";

const ruleOf = (found) => (found === null ? null : /^([a-z-]+):/.exec(found.r)[1]);
const MAIN = "fence-main-checkout";

async function leased(t) {
  const env = fenceEnv(t);
  const own = await env.lease(SESSION_A, "ABC-1", "feat/abc-1");
  return { env, own, main: realpathSync(env.repo) };
}

test("an absolute target path is judged even when the payload has no cwd", async (t) => {
  const { env, main } = await leased(t);
  assert.equal(ruleOf(await env.edit("claude", join(main, "README.md"), { cwd: null })), MAIN);
  assert.equal(ruleOf(await env.edit("omp", join(main, "new", "file.txt"), { cwd: "relative" })), MAIN);
});

test("a wrapper in front of git does not hide the verb", async (t) => {
  const { env, own, main } = await leased(t);
  for (const text of ["sudo git stash", "timeout 5 git stash", "env FOO=1 git checkout .", "nohup git stash", "command git stash", "time git reset"]) {
    assert.equal(ruleOf(await env.shell("claude", text, { cwd: main })), MAIN, text);
    assert.equal(await env.shell("claude", text, { cwd: own }), null, `own: ${text}`);
  }
});

test("pushd aims later commands and popd makes the folder unknown", async (t) => {
  const { env, own, main } = await leased(t);
  assert.equal(ruleOf(await env.shell("claude", `pushd ${main} && git stash`, { cwd: own })), MAIN);
  assert.equal(await env.shell("claude", "popd && git stash", { cwd: main }), null);
  assert.equal(await env.shell("claude", `pushd ${main} && popd && git stash`, { cwd: own }), null);
});

test("a git command whose verb is read from a cd operand is not a git command", async (t) => {
  const { env, main } = await leased(t);
  assert.equal(await env.shell("claude", `cd ${main}`, { cwd: main }), null);
  assert.equal(await env.shell("claude", `echo x | cat`, { cwd: main }), null);
});

test("a corrupt lease file, a record that fails its check and a stray file are no live lease", async (t) => {
  const env = fenceEnv(t);
  const chain = join(env.home, "leases", "github.com", "acme", "widgets", "KEY-1");
  mkdirSync(chain, { recursive: true });
  writeFileSync(join(chain, "1.json"), "{not json");
  writeFileSync(join(chain, "2.json"), JSON.stringify({ v: 1, key: "KEY-1", state: "held" }));
  writeFileSync(join(chain, "notes.txt"), "x");
  assert.equal(await env.edit("claude", join(env.repo, "README.md")), null);
  assert.equal(await env.shell("omp", "git stash", { cwd: env.repo }), null);
});
