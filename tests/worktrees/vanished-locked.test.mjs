import assert from "node:assert/strict";
import { renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { main } from "../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { createOutput, resetMasker } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { listAll } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/list.mjs";
import { createPin } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/pin.mjs";
import { VANISHED, repairAll } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/repair.mjs";
import { work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { writeFiles } from "../seams/lib/tmp.mjs";
import { git as sh, makeEnv } from "./lib/env.mjs";

afterEach(() => resetMasker());

const ALERT = `ABC-1: ${VANISHED}`;
const treeOf = (env) => join(env.home, "worktrees/github.com/acme/widgets/b1");
const stateOf = (env) => env.kit().chains.read(env.kit().chains.dirOf(env.kit().repository.identity, "ABC-1")).head.state;

async function leasedThenDeleted(t) {
  const env = makeEnv(t);
  assert.equal((await work(env.kit(), { key: "ABC-1", branch: "b1" })).exit, 0);
  rmSync(treeOf(env), { recursive: true, force: true });
  assert.match(sh(env.repo, "worktree", "list", "--porcelain"), /locked calmer key=ABC-1/);
  assert.doesNotMatch(sh(env.repo, "worktree", "list", "--porcelain"), /prunable/);
  return env;
}

async function dispatch(env, argv) {
  env.account = join(env.base, "account");
  writeFiles(env.account, { ".calmer.configured": `${env.home}\n` });
  const out = [];
  const output = createOutput({ out: (text) => out.push(text), err: () => {}, masker: { mask: (text) => text } });
  const makeContext = (base) => ({ ...base, accountHome: env.account, cwd: env.repo, env: { CLAUDE_CODE_SESSION_ID: "sess-dispatch-1" } });
  const code = await main(argv, { output, makeContext });
  return { code, out: out.join("") };
}

test("a held lease whose locked worktree folder was deleted raises the vanished alert in the list", async (t) => {
  const env = await leasedThenDeleted(t);
  assert.deepEqual((await listAll(env.kit())).alerts, [ALERT]);
  assert.equal(stateOf(env), "held");
});

test("the vanished alert of a locked worktree names the newest pin of its branch", async (t) => {
  const env = await leasedThenDeleted(t);
  const kit = env.kit();
  const pin = createPin(kit.git, kit.repository.root, { branch: "b1", sha: sh(env.repo, "rev-parse", "refs/heads/b1"), now: kit.now() });
  assert.equal(pin.ok, true);
  assert.deepEqual((await listAll(env.kit())).alerts, [`${ALERT}; newest pin ${pin.ref}`]);
});

test("repair reports the vanished locked worktree and leaves the lease held", async (t) => {
  const env = await leasedThenDeleted(t);
  assert.deepEqual(await repairAll(env.kit()), [{ key: "ABC-1", actions: [], alerts: [ALERT], untracked: [] }]);
  assert.equal(stateOf(env), "held");
});

test("status prints the vanished alert of a locked worktree whose folder was deleted", async (t) => {
  const env = await leasedThenDeleted(t);
  const shown = await dispatch(env, ["status"]);
  assert.equal(shown.code, 0);
  assert.match(shown.out, new RegExp(`alert: ${ALERT}`));
  assert.equal(stateOf(env), "held");
});

test("a folder that is only away raises the alert while it is away and not when it is back", async (t) => {
  const env = makeEnv(t);
  assert.equal((await work(env.kit(), { key: "ABC-1", branch: "b1" })).exit, 0);
  const away = join(env.base, "away");
  renameSync(treeOf(env), away);
  assert.deepEqual((await listAll(env.kit())).alerts, [ALERT]);
  renameSync(away, treeOf(env));
  assert.deepEqual((await listAll(env.kit())).alerts, []);
  assert.deepEqual(await repairAll(env.kit()), []);
});
