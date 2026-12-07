import assert from "node:assert/strict";
import { test } from "node:test";
import { productionTransport } from "../../plugins/calmer/skills/calmer/scripts/bootstrap/production-ports.mjs";
import { createMemoryKv } from "../../plugins/calmer/skills/calmer/scripts/core/request/kv.mjs";
import { createScheduler } from "../../plugins/calmer/skills/calmer/scripts/core/request/scheduler.mjs";
import { MINUTE, T0, createClock } from "./lib/clock.mjs";

const HTTP_OK = 'HTTP/2.0 200 OK\r\nx-github-request-id: R1\r\n\r\n{"ok":true}';
const isLoginRead = (args) => args.includes("--jq");

function lateProcess() {
  const clock = createClock();
  const kv = createMemoryKv();
  kv.set("gate:all", T0 + 2 * MINUTE);
  const events = [];
  const run = (tool, args) => {
    events.push({ what: isLoginRead(args) ? "probe" : "request", at: clock.now() });
    return { stderr: "", error: null, status: 0, stdout: isLoginRead(args) ? "meshin-dev\n" : HTTP_OK };
  };
  const makeScheduler = (options) => {
    events.push({ what: "scheduler", at: clock.now(), login: options.login });
    return createScheduler({ openStore: async () => kv, path: "/store/ratelimit.sqlite", now: clock.now, sleep: clock.sleep, random: () => 0.5 });
  };
  const transport = productionTransport({ home: "/h", host: "github.com", exec: { run }, atomic: {}, assertSendable: async () => {}, makeScheduler });
  return { clock, events, transport };
}

test("the login probe is sent while a secondary gate is closed, and the first request waits for the gate", async () => {
  const { clock, events, transport } = lateProcess();
  const response = await transport.rest("GET", "user");
  assert.equal(response.status, 200);
  assert.deepEqual(events.map((event) => event.what), ["probe", "scheduler", "request"]);
  assert.equal(events[0].at, T0);
  assert.equal(events[1].login, "meshin-dev");
  assert.ok(events[2].at >= T0 + 2 * MINUTE);
  assert.ok(clock.slept() >= 2 * MINUTE);
});

test("the login is read once and the gate is keyed by it, so the probe cannot wait on the gate", async () => {
  const { events, transport } = lateProcess();
  await transport.rest("GET", "user");
  await transport.rest("GET", "user");
  assert.equal(events.filter((event) => event.what === "probe").length, 1);
  assert.equal(events.filter((event) => event.what === "scheduler").length, 1);
});
