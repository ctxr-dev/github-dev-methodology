import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { main } from "../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { createOutput, resetMasker } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { writeFiles } from "../seams/lib/tmp.mjs";
import { git as sh, makeEnv } from "./lib/env.mjs";

afterEach(() => resetMasker());

function configured(t) {
  const env = makeEnv(t);
  env.account = join(env.base, "account");
  writeFiles(env.account, { ".calmer.configured": `${env.home}\n` });
  const saved = { GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL, GIT_CONFIG_NOSYSTEM: process.env.GIT_CONFIG_NOSYSTEM };
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" });
  t.after(() => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  return env;
}

async function dispatch(env, argv, { sessionId = "sess-dispatch-1" } = {}) {
  const out = [];
  const err = [];
  const output = createOutput({ out: (text) => out.push(text), err: (text) => err.push(text), masker: { mask: (text) => text } });
  const makeContext = (base) => ({ ...base, accountHome: env.account, cwd: env.repo, env: { CLAUDE_CODE_SESSION_ID: sessionId } });
  const code = await main(argv, { output, makeContext });
  return { code, out: out.join(""), err: err.join("") };
}

test("the real dispatcher runs work against a temp home and a temp repository and creates the worktree", async (t) => {
  const env = configured(t);
  const path = join(env.home, "worktrees/github.com/acme/widgets/feat-abc-1");
  const worked = await dispatch(env, ["work", "ABC-1", "--branch", "feat/abc-1"]);
  assert.deepEqual([worked.code, worked.err], [0, ""]);
  assert.match(worked.out, /^lease: ABC-1 held by claude session sess-dispatch-1 at .*feat-abc-1 \(epoch 2\)$/m);
  assert.equal(existsSync(join(path, "README.md")), true);
  const listed = sh(env.repo, "worktree", "list", "--porcelain");
  assert.match(listed, new RegExp(`worktree .*feat-abc-1`));
  assert.match(listed, /locked calmer key=ABC-1/);
  const kit = env.kit();
  assert.deepEqual(readdirSync(kit.chains.dirOf(kit.repository.identity, "ABC-1")).sort(), ["1.json", "2.json"]);
  assert.match(sh(path, "rev-parse", "--abbrev-ref", "HEAD"), /^feat\/abc-1$/);
});

test("list, a repeated work, release and adopt all run through the dispatcher", async (t) => {
  const env = configured(t);
  assert.equal((await dispatch(env, ["work", "ABC-2", "--branch", "b2"])).code, 0);
  const listed = await dispatch(env, ["worktrees", "list"]);
  assert.equal(listed.code, 0);
  assert.match(listed.out, /ABC-2 held b2 /);
  const again = JSON.parse((await dispatch(env, ["work", "ABC-2", "--json"])).out);
  assert.deepEqual([again.ok, again.data.reused], [true, true]);
  const asked = await dispatch(env, ["adopt", "ABC-2"], { sessionId: "sess-other" });
  assert.equal(asked.code, 4);
  assert.equal((await dispatch(env, ["adopt", "ABC-2", "--confirm"], { sessionId: "sess-other" })).code, 0);
  const released = await dispatch(env, ["release", "ABC-2"], { sessionId: "sess-other" });
  assert.equal(released.code, 0);
  assert.match(released.out, /released ABC-2 and unlocked its worktree/);
});

test("the dispatcher reads worktrees.copy_list from the real config layers", async (t) => {
  const env = configured(t);
  writeFileSync(join(env.repo, ".env"), "TOP=1\n");
  writeFiles(env.home, { "repos/github.com/acme/widgets/config.json": JSON.stringify({ v: 2, scope: "repo:github.com/acme/widgets", set: { "worktrees.copy_list": [".env"] }, active: true }) });
  const worked = await dispatch(env, ["work", "ABC-3", "--branch", "b3"]);
  assert.equal(worked.code, 0, worked.out + worked.err);
  assert.equal(readFileSync(join(env.home, "worktrees/github.com/acme/widgets/b3/.env"), "utf8"), "TOP=1\n");
});

test("an account without a Calmer home and a folder outside a repository fail with exit 2 and write nothing", async (t) => {
  const env = configured(t);
  const empty = join(env.base, "empty-account");
  writeFiles(empty, { ".keep": "" });
  const nohome = await dispatch({ ...env, account: empty }, ["work", "ABC-4"]);
  assert.deepEqual([nohome.code, nohome.out.trim()], [2, "calmer: this account has no Calmer home yet: run calmer init first"]);
  const outside = await dispatch({ ...env, repo: env.base }, ["work", "ABC-4"]);
  assert.equal(outside.code, 2);
  assert.match(outside.out, /not inside the work tree/);
  assert.equal(existsSync(join(env.home, "leases")), false);
  assert.equal(existsSync(join(env.home, "worktrees")), false);
});
