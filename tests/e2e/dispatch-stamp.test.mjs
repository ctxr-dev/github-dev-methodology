import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { tmpDir } from "../seams/lib/tmp.mjs";

const STAMP = new URL("../../e2e/scenarios/lib/dispatch-stamp.mjs", import.meta.url).href;
const SLEEP_SECONDS = 0.05;

function script(path, text) {
  writeFileSync(path, text);
  chmodSync(path, 0o755);
  return path;
}

function runDriver(t) {
  const dir = tmpDir(t, "e2e-stamp-");
  const gh = script(join(dir, "gh"), `#!/bin/sh\nsleep ${SLEEP_SECONDS}\necho "$E2E_GH_CALL"\n`);
  const other = script(join(dir, "other"), '#!/bin/sh\necho "[${E2E_GH_CALL-unset}]"\n');
  const driver = join(dir, "driver.mjs");
  writeFileSync(driver, [
    'import { spawnSync } from "node:child_process";',
    `import { stampGhCalls } from ${JSON.stringify(STAMP)};`,
    "stampGhCalls();",
    'const run = (command) => spawnSync(command, [], { env: { ...process.env }, encoding: "utf8" }).stdout.trim();',
    `console.log(JSON.stringify({ first: run(${JSON.stringify(gh)}), second: run(${JSON.stringify(gh)}), other: run(${JSON.stringify(other)}) }));`,
    "",
  ].join("\n"));
  const stamps = join(dir, "stamps.jsonl");
  writeFileSync(stamps, "");
  const result = spawnSync(process.execPath, [driver], { env: { ...process.env, E2E_GH_STAMPS: stamps }, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return { seen: JSON.parse(result.stdout), stamps: readFileSync(stamps, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) };
}

test("each gh call gets its own id in its environment and the product's dispatch and return moments in the stamps file", (t) => {
  const { seen, stamps } = runDriver(t);
  assert.notEqual(seen.first, "");
  assert.notEqual(seen.first, seen.second);
  assert.deepEqual(stamps.map((stamp) => stamp.call), [seen.first, seen.second]);
  for (const stamp of stamps) {
    assert.ok(Number.isFinite(stamp.dispatched) && Number.isFinite(stamp.returned));
    assert.ok(stamp.returned - stamp.dispatched >= SLEEP_SECONDS * 1000 - 5, `the call took ${stamp.returned - stamp.dispatched} ms`);
  }
  assert.ok(stamps[1].dispatched >= stamps[0].returned);
});

test("a program that is not gh gets no id and leaves no stamp", (t) => {
  const { seen, stamps } = runDriver(t);
  assert.equal(seen.other, "[unset]");
  assert.equal(stamps.length, 2);
});

test("installing the stamps without a file to write them to fails at once", async () => {
  const { stampGhCalls } = await import(STAMP);
  assert.throws(() => stampGhCalls({}), /E2E_GH_STAMPS/);
});
