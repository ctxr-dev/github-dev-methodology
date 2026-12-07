import assert from "node:assert/strict";
import { test } from "node:test";
import { run as runWork } from "../../plugins/calmer/skills/calmer/scripts/commands/work.mjs";
import { baseSnapshot } from "../outcomes/lib/world.mjs";
import { makeEnv, SESSION_A } from "./lib/env.mjs";

const output = { line: async () => {}, lines: async () => {}, errorLine: async () => {}, json: async () => {} };
const WAITING_SINCE = "2026-12-01T05:00:00.000Z";
const NOTICE = "Agent pull requests waiting for you";

async function scene(t, { limit, held, host = {} }) {
  const env = makeEnv(t);
  const settings = { "worktrees.copy_list": [], "wip.review_queue": limit };
  const pulls = {};
  const lookups = { count: 0 };
  const evidence = { pullFor: async ({ branch }) => { lookups.count += 1; return pulls[branch] ?? null; } };
  const ctx = {
    output,
    runtime: env.runtime(SESSION_A, { config: (key) => settings[key], evidence }),
    changeHost: { snapshot: async (ref) => ({ ...baseSnapshot(), number: ref.number }), ...host },
    attention: () => ({ verdict: "you", reason: "ci_red", since: WAITING_SINCE, needs_you: true, who: [] }),
  };
  for (let index = 1; index <= held; index += 1) {
    const started = await runWork([`ABC-${index}`, "--branch", `feat/abc-${index}`], ctx);
    assert.equal(started.exit, 0, started.lines?.join("\n"));
    pulls[`feat/abc-${index}`] = { state: "open", number: index };
  }
  lookups.count = 0;
  const leases = () => env.kit().chains.summary(env.kit().repository.identity).length;
  return { ctx, lookups, leases, pulls };
}

const noticesOf = (result) => result.lines.filter((line) => line.includes(NOTICE));

test("a start with as many agent pull requests waiting as the limit prints one warning line and still starts", async (t) => {
  const { ctx, leases } = await scene(t, { limit: 2, held: 2 });
  const started = await runWork(["ABC-3", "--branch", "feat/abc-3"], ctx);
  assert.equal(started.exit, 0, started.lines.join("\n"));
  const notices = noticesOf(started);
  assert.equal(notices.length, 1);
  assert.match(notices[0], /waiting for you: 2\b/);
  assert.match(notices[0], /limit is 2\b/);
  assert.ok(started.lines.some((line) => line.startsWith("lease: ABC-3 held")));
  assert.equal(leases(), 3);
});

test("the key that starts is not counted, so its own pull request neither raises the warning nor is read", async (t) => {
  const { ctx, lookups, pulls } = await scene(t, { limit: 1, held: 0 });
  pulls["feat/abc-1"] = { state: "open", number: 1 };
  const started = await runWork(["ABC-1", "--branch", "feat/abc-1"], ctx);
  assert.equal(started.exit, 0, started.lines.join("\n"));
  assert.deepEqual(noticesOf(started), []);
  assert.equal(lookups.count, 0);
});

test("a start below the limit prints no warning line", async (t) => {
  const { ctx } = await scene(t, { limit: 3, held: 2 });
  const started = await runWork(["ABC-3", "--branch", "feat/abc-3"], ctx);
  assert.equal(started.exit, 0, started.lines.join("\n"));
  assert.deepEqual(noticesOf(started), []);
});

test("with wip.review_queue off a start prints no warning line and reads no pull request", async (t) => {
  const { ctx, lookups } = await scene(t, { limit: "off", held: 3 });
  const started = await runWork(["ABC-4", "--branch", "feat/abc-4"], ctx);
  assert.equal(started.exit, 0, started.lines.join("\n"));
  assert.deepEqual(noticesOf(started), []);
  assert.equal(lookups.count, 0);
});

test("a second work of a key the session already holds starts nothing and prints no warning line", async (t) => {
  const { ctx } = await scene(t, { limit: 1, held: 2 });
  const again = await runWork(["ABC-1", "--branch", "feat/abc-1"], ctx);
  assert.equal(again.exit, 0, again.lines.join("\n"));
  assert.equal(again.data.reused, true);
  assert.deepEqual(noticesOf(again), []);
});

test("a host that cannot be read neither refuses the start nor prints a warning line", async (t) => {
  const down = { snapshot: async () => { throw new Error("the host is down"); } };
  const { ctx, leases } = await scene(t, { limit: 1, held: 2, host: down });
  const started = await runWork(["ABC-3", "--branch", "feat/abc-3"], ctx);
  assert.equal(started.exit, 0, started.lines.join("\n"));
  assert.deepEqual(noticesOf(started), []);
  assert.equal(leases(), 3);
});
