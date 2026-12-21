import assert from "node:assert/strict";
import { test } from "node:test";
import { composeWorld } from "../seams/lib/compose-world.mjs";
import "../seams/lib/scoped-account.preload.mjs";

const KEY = "context.pack_max_chars";
const SESSION = { CLAUDE_CODE_SESSION_ID: "sess-bounds-1" };
const PREVIEW = /--apply ([0-9a-f]{16})/;

function worldOf(t) {
  const world = composeWorld(t, { extraEnv: SESSION });
  process.env.CALMER_TEST_ACCOUNT = world.account;
  return world;
}

const setOf = (world, value) => world.inProcess(["config", "set", "--scope", "global", KEY, value]);

test("a pack size below 500 or above 16,000 characters, or not a whole number, is refused with its bounds and writes nothing", async (t) => {
  const world = worldOf(t);
  for (const value of ["499", "16001", "1", "0", "-4000", "12.5", "many"]) {
    const refused = await setOf(world, value);
    assert.notEqual(refused.exit, 0, value);
    assert.doesNotMatch(refused.out, PREVIEW, value);
  }
  const low = await setOf(world, "499");
  const high = await setOf(world, "16001");
  assert.match(low.out + low.err, /at least 500/);
  assert.match(high.out + high.err, /at most 16000/);
  const explained = await world.inProcess(["config", "explain", KEY]);
  assert.match(explained.out, /4000 \(source: default\)/);
});

test("the two ends of the bounds are accepted", async (t) => {
  const world = worldOf(t);
  for (const value of ["500", "16000"]) {
    const preview = await setOf(world, value);
    assert.match(preview.out, PREVIEW, value);
  }
});
