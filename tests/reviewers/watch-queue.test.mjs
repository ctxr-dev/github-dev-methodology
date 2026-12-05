import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as watch from "../../plugins/calmer/skills/calmer/scripts/commands/pr-watch.mjs";
import { compileSchema } from "../../plugins/calmer/skills/calmer/scripts/core/data.mjs";
import { lineOf, tupleOf } from "../../plugins/calmer/skills/calmer/scripts/core/watch/line.mjs";
import { watchPull } from "../../plugins/calmer/skills/calmer/scripts/core/watch/loop.mjs";
import { snapshotOf } from "./lib/snapshots.mjs";
import { clockAt, feed, merged, queued, sequence, waiting, worldOf } from "./lib/watch-world.mjs";

const eventSchema = compileSchema(JSON.parse(readFileSync(new URL("../fixtures/contracts/schemas/events.schema.json", import.meta.url), "utf8")));
const AT = "2026-12-01T09:00:00.000Z";

test("CHB-2: a line carries the queue position, and a line that is not in the queue carries no position key", () => {
  assert.equal(lineOf(snapshotOf(), queued(3), AT).position, 3);
  assert.equal("position" in lineOf(snapshotOf(), waiting(), AT), false);
});

test("CHB-2: a new position is a new tuple, the same position is not", () => {
  assert.notEqual(tupleOf(queued(3)), tupleOf(queued(2)));
  assert.equal(tupleOf(queued(3)), tupleOf(queued(3)));
});

test("CHB-2: the watch prints a line each time the position changes and keeps watching until merged", async () => {
  const clock = clockAt();
  const lines = [];
  const result = await watchPull({ changeHost: feed([snapshotOf()]), ref: {}, attention: sequence([queued(3), queued(3), queued(2), queued(1), merged]), now: clock.now, sleep: clock.sleep, random: () => 0.5, emit: (line) => lines.push([line.event, line.position]) });
  assert.equal(result.exit, 0);
  assert.deepEqual(lines, [["queue", 3], ["queue", 2], ["queue", 1], ["merged", undefined]]);
});

test("CHB-2: calmer pr watch says queued, position N", async () => {
  const world = worldOf({ snapshots: [snapshotOf()], answers: [queued(3), queued(2), merged] });
  const result = await watch.run(["7"], world.ctx);
  assert.equal(result.exit, 0);
  assert.deepEqual(world.output.map((text) => text.replace(/^\S+ /, "")), ["#7 queue: queued, position 3", "#7 queue: queued, position 2", "#7 merged: merged"]);
});

test("CHB-2: calmer pr watch --events carries position on a queued line only, and every line still fits the schema", async () => {
  const world = worldOf({ snapshots: [snapshotOf()], answers: [queued(3), merged] });
  const result = await watch.run(["7", "--events"], world.ctx);
  assert.equal(result.exit, 0);
  const lines = world.output.map((text) => JSON.parse(text));
  assert.deepEqual(lines.map((line) => line.position), [3, undefined]);
  for (const line of lines) assert.deepEqual(eventSchema(line), [], JSON.stringify(line));
});
