import assert from "node:assert/strict";
import { test } from "node:test";
import { createMemoryKv } from "../../plugins/calmer/skills/calmer/scripts/core/request/kv.mjs";
import { createScheduler } from "../../plugins/calmer/skills/calmer/scripts/core/request/scheduler.mjs";
import { classify, createTransport } from "../../plugins/calmer/skills/calmer/scripts/providers/github/transport.mjs";
import { MINUTE, SECOND, T0, createClock } from "./lib/clock.mjs";

const RESET = 1_700_000_100;
const LIMIT = { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(RESET), "x-ratelimit-resource": "core" };

const CASES = [
  ["403 with retry-after is a secondary limit with that wait", { status: 403, headers: { "retry-after": "30" }, body: { message: "slow down" } }, { kind: "secondary", retryAfterMs: 30_000 }],
  ["429 with no marker is a secondary limit", { status: 429, headers: {}, body: null }, { kind: "secondary", retryAfterMs: null }],
  ["403 with remaining 0 is a primary limit with its resource and reset", { status: 403, headers: LIMIT, body: { message: "API rate limit exceeded" } }, { kind: "primary", resource: "core", resetAtMs: RESET * 1000 }],
  ["403 with the secondary message is a secondary limit", { status: 403, headers: {}, body: { message: "You have exceeded a secondary rate limit." } }, { kind: "secondary", retryAfterMs: null }],
  ["403 with the abuse message is a secondary limit", { status: 403, headers: {}, body: { message: "abuse detection mechanism" } }, { kind: "secondary" }],
  ["403 with no marker is a permission failure and sets no gate", { status: 403, headers: {}, body: { message: "Resource not accessible by integration" } }, { kind: "forbidden" }],
  ["a retry-after that is not a number is ignored", { status: 403, headers: { "retry-after": "soon" }, body: { message: "nope" } }, { kind: "forbidden" }],
  ["a negative retry-after is ignored", { status: 403, headers: { "retry-after": "-5" }, body: { message: "nope" } }, { kind: "forbidden" }],
  ["a huge retry-after is passed on for the store to clip", { status: 429, headers: { "retry-after": "1000000000" }, body: null }, { kind: "secondary", retryAfterMs: 1_000_000_000_000 }],
  ["a garbage reset is ignored", { status: 403, headers: { ...LIMIT, "x-ratelimit-reset": "soon" }, body: {} }, { kind: "primary", resetAtMs: null }],
  ["a GraphQL RATE_LIMITED error is a primary limit on graphql", { status: 200, headers: {}, body: { errors: [{ type: "RATE_LIMITED", message: "API rate limit exceeded" }] } }, { kind: "primary", resource: "graphql" }],
  ["a GraphQL secondary message is a secondary limit", { status: 200, headers: { "retry-after": "20" }, body: { errors: [{ message: "You have exceeded a secondary rate limit" }] } }, { kind: "secondary", retryAfterMs: 20_000 }],
  ["GraphQL errors next to data are a failure", { status: 200, headers: {}, body: { data: { a: 1 }, errors: [{ message: "boom" }] } }, { kind: "graphql" }],
  ["an empty GraphQL errors array is fine", { status: 200, headers: {}, body: { data: {}, errors: [] } }, { kind: "ok" }],
  ["a 502 is a server error", { status: 502, headers: {}, body: "<html>bad gateway</html>" }, { kind: "server" }],
  ["a 500 with a JSON error is a server error", { status: 500, headers: {}, body: { message: "Server Error" } }, { kind: "server" }],
  ["no response is a transport error", { status: 0, headers: {}, body: null }, { kind: "transport" }],
  ["a 404 is a client error", { status: 404, headers: {}, body: { message: "Not Found" } }, { kind: "client" }],
  ["a 422 with an errors array is a client error, not a GraphQL one", { status: 422, headers: {}, body: { message: "Validation Failed", errors: [{ code: "missing" }] } }, { kind: "client" }],
  ["a redirect is a client error", { status: 302, headers: {}, body: null }, { kind: "client" }],
  ["a 204 is fine", { status: 204, headers: {}, body: null }, { kind: "ok" }],
  ["a 200 with data is fine", { status: 200, headers: {}, body: { data: { a: 1 } } }, { kind: "ok" }],
];

for (const [name, input, want] of CASES) {
  test(`classify: ${name}`, () => {
    const got = classify(input);
    for (const [key, value] of Object.entries(want)) assert.equal(got[key], value, key);
    assert.equal(got.failure, want.kind !== "ok");
  });
}

test("the classifier is pure: the same response gives equal outcomes, the input is untouched and the outcome is frozen", () => {
  const input = Object.freeze({ status: 403, headers: Object.freeze({ ...LIMIT }), body: Object.freeze({ message: "x" }) });
  const first = classify(input);
  const second = classify(input);
  assert.deepEqual(first, second);
  assert.notEqual(first, second);
  assert.ok(Object.isFrozen(first));
  assert.deepEqual(Object.keys(input), ["status", "headers", "body"]);
});

test("a response with missing headers or an odd body never throws", () => {
  for (const input of [{ status: 200 }, { status: 403 }, { status: 0 }, { status: 500, headers: {}, body: null }, { status: 200, headers: {}, body: "text" }, { status: 200, headers: {}, body: { errors: "nope" } }]) {
    assert.doesNotThrow(() => classify(input), JSON.stringify(input));
  }
});

test("a poisoned retry-after through the whole transport still waits at most 15 minutes", async () => {
  const clock = createClock();
  const scheduler = createScheduler({ openStore: async () => createMemoryKv(), path: "x", now: clock.now, sleep: clock.sleep, random: () => 0 });
  const replies = [{ status: 0, stdout: "HTTP/2.0 429 Too Many Requests\r\nretry-after: 1000000000\r\n\r\n{}", stderr: "" }, { status: 0, stdout: 'HTTP/2.0 200 OK\r\n\r\n{"ok":true}', stderr: "" }];
  let sent = 0;
  const exec = { run: () => ({ signal: null, error: null, ...replies[sent++] }) };
  const transport = createTransport({ exec, scheduler, assertSendable: async () => {} });
  assert.equal((await transport.rest("GET", "user")).attempts, 2);
  assert.ok(clock.now() - T0 <= 15 * MINUTE + SECOND, `waited ${clock.now() - T0} ms`);
  assert.ok(clock.sleeps.every((ms) => ms <= MINUTE));
});
