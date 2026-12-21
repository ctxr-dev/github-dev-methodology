import assert from "node:assert/strict";
import { test } from "node:test";
import { createMemoryKv } from "../../plugins/calmer/skills/calmer/scripts/core/request/kv.mjs";
import { createScheduler } from "../../plugins/calmer/skills/calmer/scripts/core/request/scheduler.mjs";
import { classify, createTransport } from "../../plugins/calmer/skills/calmer/scripts/providers/github/transport.mjs";
import { MINUTE, SECOND, T0, createClock } from "./lib/clock.mjs";

const SENT = "Tue, 14 Nov 2023 22:13:20 GMT";
const TEN_MINUTES_LATER = "Tue, 14 Nov 2023 22:23:20 GMT";
const BEFORE_SENT = "Tue, 14 Nov 2023 22:00:00 GMT";

const answer = (status, headers, body = null) => ({ status, headers, body });

test("R5-OU-32: a retry-after that is an HTTP-date is the wait from the response date to that date", () => {
  for (const status of [403, 429]) {
    const verdict = classify(answer(status, { "retry-after": TEN_MINUTES_LATER, date: SENT }, { message: "slow down" }));
    assert.equal(verdict.kind, "secondary", String(status));
    assert.equal(verdict.retryAfterMs, 10 * MINUTE, String(status));
  }
});

test("R5-OU-32: an HTTP-date in the past is a wait of zero and still a secondary limit", () => {
  const verdict = classify(answer(403, { "retry-after": BEFORE_SENT, date: SENT }, { message: "nope" }));
  assert.equal(verdict.kind, "secondary");
  assert.equal(verdict.retryAfterMs, 0);
});

test("R5-OU-32: an HTTP-date with no readable response date is still a secondary limit, and the gate ladder sets the wait", () => {
  for (const headers of [{ "retry-after": TEN_MINUTES_LATER }, { "retry-after": TEN_MINUTES_LATER, date: "yesterday" }]) {
    const verdict = classify(answer(403, headers, { message: "nope" }));
    assert.equal(verdict.kind, "secondary");
    assert.equal(verdict.retryAfterMs, null);
  }
});

test("R5-OU-32: a GraphQL secondary message with an HTTP-date retry-after carries the wait", () => {
  const verdict = classify(answer(200, { "retry-after": TEN_MINUTES_LATER, date: SENT }, { errors: [{ message: "You have exceeded a secondary rate limit" }] }));
  assert.equal(verdict.retryAfterMs, 10 * MINUTE);
});

test("R5-OU-32: a retry-after that is neither seconds nor an HTTP-date is still ignored, and so is a loose date", () => {
  for (const value of ["soon", "2023-11-14T22:23:20Z", "14 Nov 2023", "Tue Nov 14 2023 22:23:20", ""]) {
    assert.equal(classify(answer(403, { "retry-after": value, date: SENT }, { message: "nope" })).kind, "forbidden", value);
  }
});

test("R5-OU-32: through the whole transport a 429 with an HTTP-date waits for that date before the second request", async () => {
  const clock = createClock();
  const scheduler = createScheduler({ openStore: async () => createMemoryKv(), path: "x", now: clock.now, sleep: clock.sleep, random: () => 0 });
  const stamps = [];
  const replies = [`HTTP/2.0 429 Too Many Requests\r\nretry-after: ${TEN_MINUTES_LATER}\r\ndate: ${SENT}\r\n\r\n{}`, 'HTTP/2.0 200 OK\r\n\r\n{"ok":true}'];
  const exec = { run: () => ({ signal: null, error: null, status: 0, stderr: "", stdout: (stamps.push(clock.now()), replies[stamps.length - 1]) }) };
  const transport = createTransport({ exec, scheduler, assertSendable: async () => {} });
  assert.equal((await transport.rest("GET", "user")).attempts, 2);
  assert.ok(stamps[1] - stamps[0] >= 10 * MINUTE, `second request after ${stamps[1] - stamps[0]} ms`);
  assert.ok(stamps[1] - stamps[0] <= 10 * MINUTE + SECOND, `second request after ${stamps[1] - stamps[0]} ms`);
  assert.equal(stamps[0], T0);
});
