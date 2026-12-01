import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { openStore } from "../../plugins/calmer/skills/calmer/scripts/core/request/store.mjs";
import { LIMITS } from "../../plugins/calmer/skills/calmer/scripts/core/request/timing.mjs";
import { LIB_DIR, tmpDir } from "./lib/paths.mjs";
import { STORM_TIMING } from "./lib/storm-timing.mjs";

const WORKER = join(LIB_DIR, "storm-worker.mjs");

function runWorker(path, count) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--no-warnings", WORKER, path, String(count)], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("close", (code) => (code === 0 ? resolve(JSON.parse(out)) : reject(new Error(`worker exited ${code}: ${err}`))));
  });
}

test("four real processes write at once and share one budget: no shared slot, no broken spacing, no broken sustained rate", { timeout: 2 * LIMITS.busyTimeoutMs }, async (t) => {
  const path = join(tmpDir(t), "ratelimit.sqlite");
  (await openStore(path, { ensureDirectory: async (dir) => mkdirSync(dir, { recursive: true }) })).close();
  const batches = await Promise.all([1, 2, 3, 4].map(() => runWorker(path, 60)));
  const slots = batches.flat().sort((a, b) => a - b);
  assert.equal(slots.length, 240);
  assert.equal(new Set(slots).size, 240);
  for (let at = 1; at < slots.length; at += 1) assert.ok(slots[at] - slots[at - 1] >= STORM_TIMING.spacingMs, `slots ${at - 1} and ${at} are too close`);
  for (let from = 0; from < slots.length; from += 1) {
    for (let to = from + STORM_TIMING.burst; to < slots.length; to += 1) {
      const needed = (to - from - (STORM_TIMING.burst - 1)) * STORM_TIMING.sustainedMs;
      assert.ok(slots[to] - slots[from] >= needed, `slots ${from} and ${to} break the sustained rate`);
    }
  }
});
