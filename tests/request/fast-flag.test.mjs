import assert from "node:assert/strict";
import { test } from "node:test";
import { productionTransport } from "../../plugins/calmer/skills/calmer/scripts/bootstrap/production-ports.mjs";
import { parseArgv } from "../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { createMemoryKv } from "../../plugins/calmer/skills/calmer/scripts/core/request/kv.mjs";
import { createScheduler } from "../../plugins/calmer/skills/calmer/scripts/core/request/scheduler.mjs";
import { composeWorld } from "../seams/lib/compose-world.mjs";
import { SECOND, createClock } from "./lib/clock.mjs";

const WRITES = 50;
const total = (gaps) => gaps.reduce((sum, gap) => sum + gap, 0);
const reply = (stdout) => ({ status: 0, signal: null, stdout, stderr: "", error: null });
const OK = 'HTTP/2.0 200 OK\r\n\r\n{"data":{"touch":true}}';
const gapsOf = (times) => times.slice(1).map((at, index) => at - times[index]);
const memoryScheduler = (options, clock) => createScheduler({ openStore: async () => createMemoryKv(), path: "/memory/ratelimit.sqlite", now: clock.now, sleep: clock.sleep, random: () => 0.5, fast: options.fast });

async function writeTimes(options) {
  const clock = createClock();
  const sent = [];
  const exec = { run: (tool, args) => (args.includes("user") ? reply("octocat\n") : (sent.push(clock.now()), reply(OK))) };
  const transport = productionTransport({ home: "/home", host: "github.com", exec, makeScheduler: (given) => memoryScheduler(given, clock), ...options });
  for (let count = 0; count < WRITES; count += 1) await transport.graphql("mutation { touch }", {});
  return sent;
}

test("RL-5: --fast is a global flag, so the dispatcher takes it before a command sees its arguments", () => {
  assert.deepEqual(parseArgv(["pr", "watch", "--fast", "o/r#7"]), { flags: { json: false, help: false, fast: true }, args: ["pr", "watch", "o/r#7"], words: ["pr", "watch"] });
  assert.equal(parseArgv(["pr", "watch"]).flags.fast, false);
});

test("RL-5: a transport built with fast sends every write one second after the last, and one built without it slows to eight seconds after the burst", async () => {
  const fast = gapsOf(await writeTimes({ fast: true }));
  assert.deepEqual(fast, Array(WRITES - 1).fill(SECOND));
  const normal = gapsOf(await writeTimes({}));
  assert.equal(normal.at(-1), 8 * SECOND, normal.join());
  assert.ok(total(normal) >= total(fast) + 20 * SECOND, `${total(normal)} against ${total(fast)}`);
});

test("RL-5: a CLI run with --fast builds the scheduler with fast, and a run without it does not", async (t) => {
  const seen = [];
  const makeScheduler = (options) => {
    seen.push(options.fast);
    return createScheduler({ openStore: async () => createMemoryKv(), path: "/memory/ratelimit.sqlite", fast: options.fast });
  };
  const world = composeWorld(t, { makeScheduler });
  await world.inProcess(["pr", "watch", "acme/widgets#7", "--bounded", "1", "--fast"]);
  await world.inProcess(["pr", "watch", "acme/widgets#7", "--bounded", "1"]);
  assert.deepEqual(seen, [true, false]);
});
