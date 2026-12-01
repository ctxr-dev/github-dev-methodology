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

const OWN_LAYER = JSON.stringify({ v: 2, scope: "repo:github.com/acme/widgets", set: { "naming.branch": { mode: "own" } }, active: true });
const OWN_LINE = "Name the branch, the PR title and the description with your own rules; Calmer checks none of them.";
const detachedHead = (path) => sh(path, "rev-parse", "--abbrev-ref", "HEAD") === "HEAD";

test("with naming.branch set to own in the repo layer, work through the dispatcher makes a detached locked worktree named by the key", async (t) => {
  const env = configured(t);
  writeFiles(env.home, { "repos/github.com/acme/widgets/config.json": OWN_LAYER });
  const path = join(env.home, "worktrees/github.com/acme/widgets/ABC-5");
  const worked = await dispatch(env, ["work", "ABC-5"]);
  assert.deepEqual([worked.code, worked.err], [0, ""]);
  assert.match(worked.out, /^lease: ABC-5 held by claude session sess-dispatch-1 at .*\/ABC-5 \(epoch 2\)$/m);
  assert.ok(worked.out.split("\n").includes(`Work key: ABC-5. ${OWN_LINE}`));
  assert.equal(detachedHead(path), true);
  assert.equal(sh(path, "rev-parse", "HEAD"), sh(env.repo, "rev-parse", "origin/main"));
  const listed = sh(env.repo, "worktree", "list", "--porcelain");
  assert.ok(listed.split("\n\n").some((block) => block.includes(`/ABC-5\n`) && block.includes("detached") && block.includes("locked calmer key=ABC-5")));
  assert.equal(sh(env.repo, "branch", "--format=%(refname:short)"), "main");
  const kit = env.kit();
  assert.deepEqual(readdirSync(kit.chains.dirOf(kit.repository.identity, "ABC-5")).sort(), ["1.json", "2.json"]);
  const json = JSON.parse((await dispatch(env, ["work", "ABC-5", "--json"])).out);
  assert.deepEqual([json.ok, json.data.reused, json.data.contextLine], [true, true, `Work key: ABC-5. ${OWN_LINE}`]);
});

test("after the agent runs git switch -c, worktrees list through the dispatcher prints branch changed once and records the branch", async (t) => {
  const env = configured(t);
  writeFiles(env.home, { "repos/github.com/acme/widgets/config.json": OWN_LAYER });
  await dispatch(env, ["work", "ABC-6"]);
  sh(join(env.home, "worktrees/github.com/acme/widgets/ABC-6"), "switch", "-q", "-c", "agent-six");
  const first = await dispatch(env, ["worktrees", "list"]);
  assert.equal(first.code, 0);
  assert.match(first.out, /alert: ABC-6: branch changed: \(detached\) to agent-six/);
  assert.match(first.out, /ABC-6 held agent-six /);
  const second = await dispatch(env, ["worktrees", "list"]);
  assert.doesNotMatch(second.out, /branch changed/);
  const kit = env.kit();
  const records = kit.chains.read(kit.chains.dirOf(kit.repository.identity, "ABC-6")).records;
  assert.deepEqual(records.map((record) => [record.epoch, record.state, record.branch]), [[1, "creating", null], [2, "held", null], [3, "held", "agent-six"]]);
});

test("own-rules work with no key through the dispatcher makes a slug-and-suffix folder and no lease, and template mode refuses it", async (t) => {
  const env = configured(t);
  const refused = await dispatch(env, ["work"]);
  assert.deepEqual([refused.code, existsSync(join(env.home, "worktrees"))], [2, false]);
  assert.match(refused.out, /a work key is needed unless your own rules name the branch/);
  writeFiles(env.home, { "repos/github.com/acme/widgets/config.json": OWN_LAYER });
  const worked = await dispatch(env, ["work"]);
  assert.deepEqual([worked.code, worked.err], [0, ""]);
  const folders = readdirSync(join(env.home, "worktrees/github.com/acme/widgets"));
  assert.equal(folders.length, 1);
  assert.match(folders[0], /^work-[a-z0-9]{4}$/);
  assert.equal(detachedHead(join(env.home, "worktrees/github.com/acme/widgets", folders[0])), true);
  assert.match(worked.out, /no lease: this worktree has no work key/);
  assert.ok(worked.out.split("\n").includes(OWN_LINE));
  assert.deepEqual(env.kit().chains.keys(env.kit().repository.identity), []);
});

test("a bad naming answer in the layer fails the work command with exit 2 and creates nothing", async (t) => {
  const env = configured(t);
  writeFiles(env.home, { "repos/github.com/acme/widgets/config.json": JSON.stringify({ v: 2, scope: "repo:github.com/acme/widgets", set: { "naming.branch": { mode: "own", template: 5 } }, active: true }) });
  const worked = await dispatch(env, ["work", "ABC-7"]);
  assert.notEqual(worked.code, 0);
  assert.equal(existsSync(join(env.home, "worktrees")), false);
});
