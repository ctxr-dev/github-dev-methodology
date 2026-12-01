import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CLAUDE_HOOKS, CODEX_HOOKS } from "../tools/gen/hook-wiring.mjs";
import { RESULT_DEADLINE_MS, WATCHDOG_MS } from "../../plugins/calmer/omp/handlers.js";
import { START_DEADLINE_MS } from "../../plugins/calmer/omp/maskhost.js";
import { FALLBACK_BUDGET_MS } from "../../plugins/calmer/skills/calmer/scripts/clients/drift-session.mjs";
import { DEFAULT_DEADLINE_MS } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { GIT_READ_LIMIT_MS } from "../../plugins/calmer/skills/calmer/scripts/clients/hook-git.mjs";
import { DEADLINE_MARGIN_MS } from "../../plugins/calmer/skills/calmer/scripts/clients/hook-providers.mjs";
import { kitOf } from "../../plugins/calmer/skills/calmer/scripts/clients/secrets/kit.mjs";
import { REPO, watchdogSecondsOf } from "./lib/sandbox.mjs";

const SECOND = 1000;
const LAUNCHER = join(REPO, "plugins", "calmer", "skills", "calmer", "scripts", "clients", "launcher.sh");
const LAUNCHER_WATCHDOG_MS = watchdogSecondsOf(readFileSync(LAUNCHER, "utf8")) * SECOND;

function clientEntries(file) {
  const { hooks } = JSON.parse(readFileSync(join(REPO, file), "utf8"));
  return Object.entries(hooks).flatMap(([event, matchers]) => matchers.flatMap((matcher) => matcher.hooks.map((hook) => ({ event, ms: hook.timeout * SECOND }))));
}

const ENTRIES = { claude: clientEntries(CLAUDE_HOOKS), codex: clientEntries(CODEX_HOOKS) };

test("a client kills a hook only after the launcher watchdog, and the watchdog fires only after the node hook deadline", () => {
  assert.ok(Number.isFinite(LAUNCHER_WATCHDOG_MS), "the watchdog line of launcher.sh was not found");
  assert.ok(LAUNCHER_WATCHDOG_MS > DEFAULT_DEADLINE_MS);
  for (const [client, entries] of Object.entries(ENTRIES)) {
    assert.ok(entries.some(({ event }) => event === "PreToolUse"), client);
    for (const { event, ms } of entries) {
      assert.ok(ms > (event === "PreToolUse" ? LAUNCHER_WATCHDOG_MS : DEFAULT_DEADLINE_MS), `${client} ${event} waits ${ms} ms`);
    }
  }
});

test("the deadline margin, a git read and the session drift check each fit inside the node hook deadline", () => {
  const usable = DEFAULT_DEADLINE_MS - DEADLINE_MARGIN_MS;
  assert.ok(DEADLINE_MARGIN_MS > 0 && DEADLINE_MARGIN_MS < DEFAULT_DEADLINE_MS);
  assert.ok(GIT_READ_LIMIT_MS <= usable, `a git read may take ${GIT_READ_LIMIT_MS} ms of ${usable} ms`);
  assert.ok(FALLBACK_BUDGET_MS <= usable, `the drift check may take ${FALLBACK_BUDGET_MS} ms of ${usable} ms`);
});

test("in OMP the masking worker start ends before the result deadline, the hook deadline before it, and the watchdog after it", () => {
  assert.ok(START_DEADLINE_MS < RESULT_DEADLINE_MS);
  assert.ok(DEFAULT_DEADLINE_MS < RESULT_DEADLINE_MS);
  assert.ok(RESULT_DEADLINE_MS < WATCHDOG_MS);
});

test("no ceiling falls below the value that a machine ten times slower than a fast one needs", () => {
  const floors = [
    ["client hook timeout", Math.min(...Object.values(ENTRIES).flat().map(({ ms }) => ms)), 60 * SECOND],
    ["launcher watchdog", LAUNCHER_WATCHDOG_MS, 50 * SECOND],
    ["node hook deadline", DEFAULT_DEADLINE_MS, 40 * SECOND],
    ["deadline margin", DEADLINE_MARGIN_MS, SECOND],
    ["git read limit", GIT_READ_LIMIT_MS, 30 * SECOND],
    ["session drift budget", FALLBACK_BUDGET_MS, 20 * SECOND],
    ["OMP masking worker start", START_DEADLINE_MS, 30 * SECOND],
    ["OMP result deadline", RESULT_DEADLINE_MS, 45 * SECOND],
    ["OMP watchdog", WATCHDOG_MS, 50 * SECOND],
  ];
  for (const [name, value, floor] of floors) assert.ok(value >= floor, `${name} is ${value} ms, below ${floor} ms`);
});

test("the secrets scanners take the start and deadline of the hook and default to the node hook deadline", () => {
  const given = kitOf({ home: "/h", now: () => 9, startedAt: 4, deadlineMs: 7 });
  assert.deepEqual([given.startedAt, given.deadlineMs], [4, 7]);
  const bare = kitOf({ home: "/h", now: () => 9 });
  assert.deepEqual([bare.startedAt, bare.deadlineMs], [9, DEFAULT_DEADLINE_MS]);
});
