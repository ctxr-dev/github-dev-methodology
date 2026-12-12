import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/pr-round.mjs";
import { CLEAN, LEAK, RECORD, SECRET_REPO, contributionWorld } from "./lib/contribution-world.mjs";
import { PULL } from "./lib/round-world.mjs";

const STOP = "Thread T1: The text holds the name of one of your repositories. Take it out, then try again.";
const HANDOFF = { ...RECORD, state: "handoff", pull: null };
const preview = (world, line) => run([String(PULL), "--replies", world.repliesFile([{ thread: "T1", kind: "fixed", line }])], world.ctx);
const previews = (world) => (existsSync(join(world.home, "previews")) ? readdirSync(join(world.home, "previews")) : []);

test("a handoff record that has no pull request number still runs the private-strings check on a pull request opened by hand", async (t) => {
  const world = contributionWorld(t, { records: [HANDOFF] });
  const found = await preview(world, LEAK);
  assert.equal(found.exit, 1);
  assert.deepEqual(found.lines, [STOP]);
  assert.equal(JSON.stringify(found).includes(SECRET_REPO), false);
  assert.deepEqual(previews(world), []);
  assert.deepEqual(world.sends(), []);
});

test("a handoff record that has no pull request number lets a clean reply through", async (t) => {
  const world = contributionWorld(t, { records: [HANDOFF] });
  const found = await preview(world, CLEAN);
  assert.equal(found.exit, 0, found.lines.join("\n"));
});

test("a handoff record with no pull request number and a started record both stay quiet for a record of another pull request number", async (t) => {
  const world = contributionWorld(t, { records: [{ ...RECORD, state: "started", pull: null }, { ...RECORD, id: "fix-2", key: "FIX-2", pull: PULL + 1 }] });
  assert.equal((await preview(world, LEAK)).exit, 0);
});
