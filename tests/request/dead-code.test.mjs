import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import * as poll from "../../plugins/calmer/skills/calmer/scripts/core/request/poll.mjs";
import { LIMITS } from "../../plugins/calmer/skills/calmer/scripts/core/request/timing.mjs";
import * as transport from "../../plugins/calmer/skills/calmer/scripts/providers/github/transport.mjs";
import { REPO_ROOT } from "./lib/paths.mjs";

const SCRIPTS = join(REPO_ROOT, "plugins/calmer/skills/calmer/scripts");

test("RL-7: the watch loop takes its poll delay from the request layer and keeps no interval of its own", () => {
  const source = readFileSync(join(SCRIPTS, "core/watch/loop.mjs"), "utf8");
  assert.match(source, /pollDelayMs\(random\)/);
  assert.doesNotMatch(source, /60_?000|0\.15/);
});

test("RL-7: the request layer keeps one poll helper, and it reads the interval and the jitter from the limits", () => {
  assert.deepEqual(Object.keys(poll), ["pollDelayMs"]);
  assert.equal(poll.pollDelayMs(() => 0.5), LIMITS.pollMs);
  assert.equal(poll.pollDelayMs(() => 1), Math.round(LIMITS.pollMs * (1 + LIMITS.pollJitter)));
});

test("RL-8: the transport exports no guarded exec, which nothing outside its own test ever used", () => {
  assert.equal(Object.hasOwn(transport, "createGuardedExec"), false);
});
