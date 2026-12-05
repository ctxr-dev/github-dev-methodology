import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { adapter as claude } from "../../plugins/calmer/skills/calmer/scripts/clients/claude/adapter.mjs";
import { adapter as codex } from "../../plugins/calmer/skills/calmer/scripts/clients/codex/adapter.mjs";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/contribute.mjs";
import { versionsLine } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/body.mjs";
import { bundleFile } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { commandContext, linesOf } from "./helpers/command-context.mjs";
import { sendWorld } from "./helpers/send-world.mjs";

const CLAUDE_ENV = Object.freeze({ CLAUDE_CODE_EXECPATH: "/opt/claude/versions/2.1.300" });

async function storedBundle(t, extra) {
  const world = sendWorld(t);
  const started = await run(["start"], commandContext(world, extra));
  assert.equal(started.exit, EXIT.ok, linesOf(started));
  return JSON.parse(readFileSync(bundleFile(world.home, "FIX-1"), "utf8"));
}

test("E7: start stores the client version that the client adapter reads from the environment", async (t) => {
  const bundle = await storedBundle(t, { client: claude, env: CLAUDE_ENV });
  assert.deepEqual(bundle.client, { name: "claude", version: "2.1.300" });
  assert.match(versionsLine(bundle), /, claude 2\.1\.300, /);
});

test("E7: a client whose adapter states no version is stored with a null version and named unknown in the posted line", async (t) => {
  const bundle = await storedBundle(t, { client: codex, env: {} });
  assert.deepEqual(bundle.client, { name: "codex", version: null });
  assert.match(versionsLine(bundle), /, codex unknown, /);
});

test("E7: the bundle holds the Calmer version and no commit, because an installed copy carries none", async (t) => {
  const bundle = await storedBundle(t, { client: claude, env: CLAUDE_ENV });
  assert.deepEqual(Object.keys(bundle.calmer), ["version"]);
  assert.match(bundle.calmer.version, /^\d+\.\d+\.\d+$/);
});
