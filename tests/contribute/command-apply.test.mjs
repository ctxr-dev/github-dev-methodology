import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/contribute.mjs";
import { NEEDS_YOU } from "../../plugins/calmer/skills/calmer/scripts/core/config/cmd-guard.mjs";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { commandContext, linesOf } from "./helpers/command-context.mjs";
import { PULL_TEXT, sendWorld } from "./helpers/send-world.mjs";

const methods = (world) => world.upstream.writes().map((call) => call.method);
const withAncestor = (world, ancestor) => ({ ...world.deps.exec, clientAncestor: () => ancestor });
const NO_PREVIEW = "0123456789abcdef";

test("L6: the command refuses send --apply in a terminal when the context names a client or a client binary is an ancestor, and writes nothing", async (t) => {
  const world = sendWorld(t);
  const refusing = [
    ...["claude", "codex", "omp"].map((client) => ({ label: `client ${client}`, client: { id: client }, ancestor: null })),
    { label: "ancestor only", client: null, ancestor: "claude" },
  ];
  for (const { label, client, ancestor } of refusing) {
    const ctx = commandContext(world, { isTerminal: true, client, exec: withAncestor(world, ancestor), prompt: async () => "y" });
    const refused = await run(["send", "--apply", NO_PREVIEW], ctx);
    assert.deepEqual({ exit: refused.exit, lines: refused.lines }, { exit: EXIT.error, lines: [NEEDS_YOU] }, label);
    assert.deepEqual(world.upstream.writes(), [], label);
  }
});

test("L6: in a terminal with no client the command asks the owner, sends nothing on an n and sends on a y", async (t) => {
  const world = sendWorld(t);
  const ctx = commandContext(world);
  assert.equal((await run(["start"], ctx)).exit, EXIT.ok);
  world.commitFix();
  const file = join(world.base, "text.json");
  writeFileSync(file, JSON.stringify(PULL_TEXT));
  const previewed = await run(["send", "--text-file", file], ctx);
  assert.equal(previewed.exit, EXIT.ok, linesOf(previewed));
  const asked = [];
  let answer = "n";
  const prompt = async (text) => {
    asked.push(text);
    return answer;
  };
  const terminal = commandContext(world, { isTerminal: true, client: null, exec: withAncestor(world, null), prompt });
  const declined = await run(["send", "--apply", previewed.data.previewId], terminal);
  assert.deepEqual({ exit: declined.exit, lines: declined.lines }, { exit: EXIT.ok, lines: ["Nothing was sent."] });
  assert.deepEqual(world.upstream.writes(), []);
  assert.equal(asked.length, 1);
  assert.match(asked[0], /accept the new version line/);
  answer = "y";
  const sent = await run(["send", "--apply", previewed.data.previewId], terminal);
  assert.equal(sent.exit, EXIT.ok, linesOf(sent));
  assert.deepEqual(methods(world), ["fork", "push", "createPull"]);
});
