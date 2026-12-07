import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { countUnknownShapes, recordUnknownShape } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/toolresult.mjs";
import { NOW, newEnv } from "./helpers.mjs";

const fileOf = (home, client) => join(home, "state", `mask-unknown.${client}`);
const writtenBy = (env, client) => JSON.parse(readFileSync(fileOf(env.home, client), "utf8"));

async function note(env, client, tool, keys = ["deeper"]) {
  await recordUnknownShape({ atomic: env.atomic, home: env.home, client, record: { tool, keys }, now: () => NOW });
}

test("F038: a record holds the tool name, the key names and the time, and no value", async () => {
  const env = newEnv();
  await note(env, "claude", "mcp__srv__tool", ["deeper", "more"]);
  const file = writtenBy(env, "claude");
  assert.equal(file.count, 1);
  assert.deepEqual(file.records, [{ tool: "mcp__srv__tool", keys: JSON.stringify(["deeper", "more"]), at: new Date(NOW).toISOString() }]);
});

test("F038: every unknown result adds to the count, and the file keeps the latest 50 records", async () => {
  const env = newEnv();
  for (let index = 0; index < 52; index += 1) await note(env, "omp", `tool-${index}`);
  const file = writtenBy(env, "omp");
  assert.equal(file.count, 52);
  assert.equal(file.records.length, 50);
  assert.equal(file.records[0].tool, "tool-2");
  assert.equal(file.records.at(-1).tool, "tool-51");
});

test("F038: a record keeps at most 50 key names", async () => {
  const env = newEnv();
  await note(env, "claude", "mcp__srv__tool", Array.from({ length: 80 }, (_, index) => `key-${String(index).padStart(2, "0")}`));
  const keys = JSON.parse(writtenBy(env, "claude").records[0].keys);
  assert.equal(keys.length, 50);
  assert.equal(keys.at(-1), "key-49");
});

test("F038: countUnknownShapes lists the clients that have records in a fixed order and leaves out the others", async () => {
  const env = newEnv();
  assert.deepEqual(countUnknownShapes({ atomic: env.atomic, home: env.home }), []);
  await note(env, "omp", "a");
  await note(env, "claude", "a");
  await note(env, "claude", "b");
  assert.deepEqual(countUnknownShapes({ atomic: env.atomic, home: env.home }), [{ client: "claude", count: 2 }, { client: "omp", count: 1 }]);
});

test("F038: a record file that is not JSON is set aside and the count starts again", async () => {
  const env = newEnv();
  await note(env, "claude", "a");
  writeFileSync(fileOf(env.home, "claude"), "{not json");
  await note(env, "claude", "b");
  assert.equal(writtenBy(env, "claude").count, 1);
  assert.deepEqual(countUnknownShapes({ atomic: env.atomic, home: env.home }), [{ client: "claude", count: 1 }]);
});
