import assert from "node:assert/strict";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { main } from "../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { createOutput, resetMasker } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { pruneOne } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/cleanup.mjs";
import { work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { writeFiles } from "../seams/lib/tmp.mjs";
import { git as sh, makeEnv } from "../worktrees/lib/env.mjs";

afterEach(() => resetMasker());

class Killed extends Error {}

const GONE_PRUNER = Object.freeze({ pid: 2147483000, start: "gone" });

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

async function dispatch(env, argv) {
  const out = [];
  const err = [];
  const output = createOutput({ out: (text) => out.push(text), err: (text) => err.push(text), masker: { mask: (text) => text } });
  const makeContext = (base) => ({ ...base, accountHome: env.account, cwd: env.repo, env: { CLAUDE_CODE_SESSION_ID: "sess-dispatch-1" } });
  const code = await main(argv, { output, makeContext });
  return { code, out: out.join(""), err: err.join("") };
}

async function prunedThenKilledAfterThePin(env) {
  const worked = await dispatch(env, ["work", "ABC-1", "--branch", "feat/abc-1"]);
  assert.equal(worked.code, 0, worked.err);
  const kit = env.kit(undefined, {});
  const killer = { ...kit.git, run: (cwd, args, options) => {
    const result = kit.git.run(cwd, args, options);
    if (args[0] === "update-ref") throw new Killed("killed after the pin");
    return result;
  } };
  const dir = kit.chains.dirOf(kit.repository.identity, "ABC-1");
  const head = kit.chains.read(dir).head;
  const row = { key: "ABC-1", branch: "feat/abc-1", leaseEpoch: head.epoch, headSha: sh(env.repo, "rev-parse", "feat/abc-1"), path: head.path };
  await assert.rejects(pruneOne({ ...kit, git: killer, creator: () => GONE_PRUNER }, row), Killed);
  assert.equal(kit.chains.read(dir).head.state, "pruning");
  return { kit, dir };
}

const stateOf = ({ kit, dir }) => kit.chains.read(dir).head.state;

test("status repairs a head left pruning by a prune killed after its pin before it computes anything", async (t) => {
  const env = configured(t);
  const stuck = await prunedThenKilledAfterThePin(env);
  const shown = await dispatch(env, ["status"]);
  assert.deepEqual([shown.code, shown.err], [0, ""]);
  assert.equal(stateOf(stuck), "held");
  assert.doesNotMatch(shown.out, /nothing needs anyone/);
  assert.match(shown.out, /ABC-1/);
  assert.match(sh(env.repo, "worktree", "list", "--porcelain"), /locked calmer key=ABC-1/);
});

test("status leaves a healthy held lease alone and writes no new epoch", async (t) => {
  const env = configured(t);
  const worked = await work(env.kit(), { key: "ABC-1", branch: "feat/abc-1" });
  assert.equal(worked.exit, 0);
  const kit = env.kit();
  const dir = kit.chains.dirOf(kit.repository.identity, "ABC-1");
  const before = kit.chains.read(dir).head.epoch;
  const shown = await dispatch(env, ["status"]);
  assert.equal(shown.code, 0);
  assert.equal(kit.chains.read(dir).head.epoch, before);
});

test("status reports a prune that left no pin and no worktree instead of saying nothing needs anyone", async (t) => {
  const env = configured(t);
  const stuck = await prunedThenKilledAfterThePin(env);
  sh(env.repo, "worktree", "unlock", stuck.kit.chains.read(stuck.dir).head.path);
  sh(env.repo, "worktree", "remove", "--force", stuck.kit.chains.read(stuck.dir).head.path);
  for (const ref of sh(env.repo, "for-each-ref", "--format=%(refname)", "refs/calmer/pruned/").split("\n").filter(Boolean)) sh(env.repo, "update-ref", "-d", ref);
  const shown = await dispatch(env, ["status"]);
  assert.equal(shown.code, 0);
  assert.equal(stateOf(stuck), "released");
  assert.match(shown.out, /alert: ABC-1: worktree vanished while the lease was held/);
});
