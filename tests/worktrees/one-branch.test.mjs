import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { makeEnv } from "./lib/env.mjs";

const chainOf = (env, key) => {
  const kit = env.kit();
  return kit.chains.read(kit.chains.dirOf(kit.repository.identity, key));
};

test("a key that is still held refuses a second branch and names the first", async (t) => {
  const env = makeEnv(t);
  assert.equal((await work(env.kit(), { key: "ABC-3", branch: "feat/one" })).exit, 0);
  const second = await work(env.kit(), { key: "ABC-3", branch: "feat/two" });
  assert.equal(second.exit, 1);
  assert.match(second.lines[0], /already has the branch feat\/one/);
  assert.deepEqual(chainOf(env, "ABC-3").records.map((record) => record.state), ["creating", "held"]);
  assert.deepEqual(readdirSync(join(env.home, "worktrees/github.com/acme/widgets")), ["feat-one"]);
  assert.equal(existsSync(join(env.home, "worktrees/github.com/acme/widgets/feat-two")), false);
});

test("a key that is still held reuses its own branch when the same branch is asked for", async (t) => {
  const env = makeEnv(t);
  assert.equal((await work(env.kit(), { key: "ABC-3", branch: "feat/one" })).exit, 0);
  const again = await work(env.kit(), { key: "ABC-3", branch: "feat/one" });
  assert.equal(again.exit, 0);
  assert.equal(again.data.reused, true);
  assert.equal(chainOf(env, "ABC-3").records.length, 2);
});
