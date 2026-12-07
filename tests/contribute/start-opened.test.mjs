import assert from "node:assert/strict";
import { test } from "node:test";
import { cloneDir, writeRecord } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { release } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { SESSION_A } from "../worktrees/lib/env.mjs";
import { sendWorld } from "./helpers/send-world.mjs";

const OPEN_URL = "https://github.com/ctxr-dev/calmer/pull/12";
const warningsOf = (result) => result.lines.filter((line) => line.startsWith("warning:"));

async function leaveInState(world, key, state) {
  await world.start(key);
  await writeRecord({ atomic: world.atomic, home: world.home, record: { ...world.record(key), state, pull: 12, url: OPEN_URL } });
}

test("L4: a start while another contribution is open warns once, names it and still starts", async (t) => {
  const world = sendWorld(t);
  await leaveInState(world, "FIX-1", "opened");
  const result = await world.start("FIX-2");
  assert.equal(result.exit, EXIT.ok, result.lines.join("\n"));
  assert.deepEqual(warningsOf(result), [`warning: FIX-1 is still open at ${OPEN_URL}. The maintainers have not answered it yet, and a second contribution adds to what they read`]);
  assert.deepEqual(result.data.stillOpen, ["FIX-1"]);
  assert.equal(world.record("FIX-2").state, "started");
  assert.deepEqual(world.upstream.writes(), []);
});

test("L4: no warning when no other contribution is open, and a restart of the open one does not warn about itself", async (t) => {
  const world = sendWorld(t);
  const first = await world.start("FIX-1");
  assert.deepEqual(warningsOf(first), []);
  await writeRecord({ atomic: world.atomic, home: world.home, record: { ...world.record("FIX-1"), state: "opened", pull: 12, url: OPEN_URL } });
  const again = await world.start("FIX-1");
  assert.deepEqual(warningsOf(again), [], again.lines.join("\n"));
});

test("L4: a merged, a closed and a handed-off contribution are not open", async (t) => {
  const world = sendWorld(t);
  await leaveInState(world, "FIX-1", "merged");
  await leaveInState(world, "FIX-2", "closed");
  await leaveInState(world, "FIX-3", "handoff");
  const result = await world.start("FIX-4");
  assert.equal(result.exit, EXIT.ok, result.lines.join("\n"));
  assert.deepEqual(warningsOf(result), []);
});

test("L4: a contribution whose record still says opened but whose lease was released is not open", async (t) => {
  const world = sendWorld(t);
  await leaveInState(world, "FIX-1", "opened");
  const released = await release(world.kit(SESSION_A, { cwd: cloneDir(world.home) }), { key: "FIX-1" });
  assert.equal(released.exit, EXIT.ok, released.lines.join("\n"));
  const result = await world.start("FIX-2");
  assert.equal(result.exit, EXIT.ok, result.lines.join("\n"));
  assert.deepEqual(warningsOf(result), []);
});
