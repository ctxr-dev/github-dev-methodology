import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run as runWork } from "../../plugins/calmer/skills/calmer/scripts/commands/work.mjs";
import { makeEnv } from "./lib/env.mjs";

const output = { line: async () => {}, lines: async () => {}, errorLine: async () => {}, json: async () => {} };

function scene(t) {
  const env = makeEnv(t);
  const asked = [];
  const contextPack = async (call) => {
    asked.push(call);
    return [`context for ${call.key}`, `pack line ${asked.length}`];
  };
  const start = (...extra) => runWork(["12", "--branch", "feat/twelve", ...extra], { output, runtime: env.runtime(undefined, { contextPack }) });
  return { env, asked, start };
}

test("a second work of a held key in the same session reuses the lease and prints the context pack again", async (t) => {
  const { asked, start } = scene(t);
  const first = await start();
  assert.equal(first.exit, 0, first.lines.join("\n"));
  assert.equal(first.data.reused, undefined);
  const second = await start();
  assert.equal(second.exit, 0, second.lines.join("\n"));
  assert.equal(second.data.reused, true);
  assert.equal(asked.length, 2);
  assert.deepEqual(asked[1], { key: "12", path: second.data.lease.path });
  assert.deepEqual(second.lines.slice(-2), ["context for 12", "pack line 2"]);
});

test("the pack of a reused lease follows the lease and worktree lines", async (t) => {
  const { start } = scene(t);
  await start();
  const second = await start();
  assert.match(second.lines[0], /^lease: 12 held by /);
  assert.match(second.lines[1], /^worktree: /);
  assert.ok(second.lines.indexOf("context for 12") > 1, second.lines.join("\n"));
});

test("a reused lease hands the --brief-file path to the context pack", async (t) => {
  const { env, asked, start } = scene(t);
  await start();
  const brief = join(env.base, "brief.md");
  writeFileSync(brief, "## Acceptance\n- [ ] `npm test` -> exits 0\n");
  const second = await start("--brief-file", brief);
  assert.equal(second.exit, 0, second.lines.join("\n"));
  assert.equal(second.data.reused, true);
  assert.equal(asked[1].briefFile, brief);
});

test("a reused lease without a context pack capability prints the lease lines only", async (t) => {
  const env = makeEnv(t);
  const start = () => runWork(["12", "--branch", "feat/twelve"], { output, runtime: env.runtime(undefined, {}) });
  await start();
  const second = await start();
  assert.equal(second.exit, 0);
  assert.equal(second.data.reused, true);
  assert.equal(second.lines.length, 2);
});
