import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { RateLimited, RequestFailed } from "../../plugins/calmer/skills/calmer/scripts/core/request/errors.mjs";
import { createMemoryKv } from "../../plugins/calmer/skills/calmer/scripts/core/request/kv.mjs";
import { createScheduler } from "../../plugins/calmer/skills/calmer/scripts/core/request/scheduler.mjs";
import { createMasker } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { API_VERSION, CALL_TIMEOUT_MS, createTransport, errorText, ghEnvironment, isMutation, parseResponse } from "../../plugins/calmer/skills/calmer/scripts/providers/github/transport.mjs";
import { LIMITS } from "../../plugins/calmer/skills/calmer/scripts/core/request/timing.mjs";
import { MINUTE, SECOND, T0, createClock } from "./lib/clock.mjs";
import { DATA_DIR, TRANSPORT_FILE } from "./lib/paths.mjs";

const SEEDED = "SEED-A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8";
const HEADERS = (headers) => Object.entries(headers).map(([name, value]) => `${name}: ${value}`).join("\r\n");
const http = (status, headers = {}, body) => `HTTP/2.0 ${status} Status\r\n${HEADERS(headers)}\r\n\r\n${body === undefined ? "" : JSON.stringify(body)}`;
const reply = (stdout, extra = {}) => ({ status: 0, stdout, stderr: "", error: null, ...extra });
const allow = async () => {};
const refuseSeeded = async (text) => {
  if (text.includes(SEEDED)) throw new Error("refused: a seeded token");
};

function fakeExec(...replies) {
  const calls = [];
  return {
    calls,
    run(tool, args, options = {}) {
      calls.push({ tool, args, options });
      return { signal: null, ...replies[Math.min(calls.length, replies.length) - 1] };
    },
  };
}

function recordingScheduler() {
  const specs = [];
  return { specs, run: async (spec, execute) => (specs.push(spec), { ...(await execute()), attempts: 1 }) };
}

const transportOf = (exec, options = {}) => createTransport({ exec, scheduler: recordingScheduler(), assertSendable: allow, ...options });

function realScheduler(kv = createMemoryKv()) {
  const clock = createClock();
  return { clock, kv, scheduler: createScheduler({ openStore: async () => kv, path: "x", now: clock.now, sleep: clock.sleep, random: () => 0.5 }) };
}

const ok = () => reply(http(200, {}, { data: { ok: true } }));

test("a failing call is still parsed: exit 1 with a 404 on stdout gives the status, the first error and the request id", async () => {
  const exec = fakeExec(reply(http(404, { "x-github-request-id": "ABCD:1234", "content-type": "application/json" }, { message: "Not Found" }), { status: 1, stderr: "gh: Not Found (HTTP 404)" }));
  await assert.rejects(transportOf(exec).rest("GET", "repos/o/r"), (error) => error instanceof RequestFailed && error.status === 404 && error.requestId === "ABCD:1234" && error.exitCode === EXIT.error && error.message === "calmer: github answered 404: Not Found (request ABCD:1234)");
});

test("a good call returns the status, the body and the request id, and runs plain gh with a timeout and the fixed gh environment", async () => {
  const exec = fakeExec(reply(http(200, { "x-github-request-id": "R1" }, { login: "alice" })));
  const result = await transportOf(exec).rest("GET", "user");
  assert.deepEqual({ status: result.status, body: result.body, requestId: result.requestId, attempts: result.attempts }, { status: 200, body: { login: "alice" }, requestId: "R1", attempts: 1 });
  assert.equal(exec.calls[0].tool, "gh");
  assert.deepEqual(exec.calls[0].options, { timeout: CALL_TIMEOUT_MS, env: ghEnvironment() });
});

test("a GraphQL response with errors is a failure even with data and exit 0, and only the first error is printed", async () => {
  const body = { data: { viewer: { login: "a" } }, errors: [{ message: "Could not resolve", type: "NOT_FOUND" }, { message: "second problem" }] };
  const exec = fakeExec(reply(http(200, { "x-github-request-id": "G1" }, body)));
  await assert.rejects(transportOf(exec).graphql("query { viewer { login } }"), (error) => error instanceof RequestFailed && error.verdict === "graphql" && /Could not resolve/.test(error.message) && !/second problem/.test(error.message));
});

test("a GraphQL call sends one JSON body on stdin and no version header", async () => {
  const exec = fakeExec(ok());
  await transportOf(exec).graphql("query($n:Int!){a(n:$n)}", { n: 5 });
  assert.deepEqual(exec.calls[0].args, ["api", "graphql", "-i", "--input", "-"]);
  assert.deepEqual(JSON.parse(exec.calls[0].options.input), { query: "query($n:Int!){a(n:$n)}", variables: { n: 5 } });
});

test("every REST call carries the version header from one constant, and changing it changes both calls", async () => {
  assert.equal(API_VERSION, "2026-03-10");
  const exec = fakeExec(ok());
  const transport = transportOf(exec);
  await transport.rest("GET", "repos/o/r");
  await transport.rest("POST", "repos/o/r/issues", { body: { title: "x" } });
  for (const call of exec.calls) assert.ok(call.args.includes("X-GitHub-Api-Version: 2026-03-10"));
  const moved = fakeExec(ok());
  const next = transportOf(moved, { apiVersion: "2030-01-01" });
  await next.rest("GET", "a");
  await next.rest("DELETE", "b");
  for (const call of moved.calls) {
    assert.ok(call.args.includes("X-GitHub-Api-Version: 2030-01-01"));
    assert.ok(!call.args.some((arg) => arg.includes(API_VERSION)));
  }
});

test("a REST call keeps its fields and body apart and a non-default host is named", async () => {
  const exec = fakeExec(ok());
  await transportOf(exec).rest("get", "repos/o/r/pulls", { fields: { per_page: 5, "state": "open" } });
  assert.deepEqual(exec.calls[0].args, ["api", "-i", "-X", "GET", "-H", "X-GitHub-Api-Version: 2026-03-10", "-f", "per_page=5", "-f", "state=open", "repos/o/r/pulls"]);
  const other = fakeExec(ok(), ok());
  await transportOf(other, { hostname: "ghe.example.com" }).graphql("query { a }");
  await transportOf(other, { hostname: "github.com" }).graphql("query { a }");
  assert.deepEqual(other.calls[0].args.slice(0, 4), ["api", "graphql", "-i", "--hostname"]);
  assert.ok(!other.calls[1].args.includes("--hostname"));
});

test("parseResponse reads CRLF and LF, joins repeated headers, keeps colons in values and survives a poisoned header name", () => {
  const crlf = parseResponse('HTTP/2.0 201 Created\r\nLocation: https://x:8080/y\r\nSet-Cookie: a=1\r\nset-cookie: b=2\r\n__proto__: polluted\r\n\r\n{"id":7}');
  assert.equal(crlf.status, 201);
  assert.equal(crlf.headers.location, "https://x:8080/y");
  assert.equal(crlf.headers["set-cookie"], "a=1, b=2");
  assert.equal(Object.getPrototypeOf(crlf.headers), null);
  assert.equal({}.polluted, undefined);
  assert.deepEqual(crlf.body, { id: 7 });
  const lf = parseResponse("HTTP/1.1 200\nX-A: 1\n\ntext body\nsecond line");
  assert.deepEqual({ status: lf.status, a: lf.headers["x-a"], body: lf.body }, { status: 200, a: "1", body: "text body\nsecond line" });
});

test("output without a status line is no response, and a head without a body has a null body", () => {
  for (const text of ["", "gh: error connecting to api.github.com", "<html>proxy</html>", undefined]) assert.equal(parseResponse(text).status, 0);
  assert.equal(parseResponse("HTTP/2.0 204 No Content\r\nx-a: 1\r\n").body, null);
});

test("an error prints the status, the first error and the request id and no other header", () => {
  const headers = { "x-github-request-id": "ID9", "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1700000000", "set-cookie": "secret=1", server: "github.com", date: "now", "x-oauth-scopes": "repo" };
  const text = errorText({ status: 403, headers, body: { message: "API rate limit exceeded for user ID 1." } });
  assert.equal(text, "calmer: github answered 403: API rate limit exceeded for user ID 1. (request ID9)");
  assert.doesNotMatch(text, /x-ratelimit|set-cookie|server|date|scopes|secret/i);
  assert.equal(errorText({ status: 0, headers: {}, body: "gh: offline" }), "calmer: github answered no response: gh: offline");
  const long = errorText({ status: 422, headers: {}, body: { message: `first line\nsecond line ${"x".repeat(900)}` } });
  assert.ok(long.length < 400);
  assert.doesNotMatch(long, /\n/);
});

test("a body, a variable, a field, a path or a query that holds a seeded token never reaches the fake exec", async () => {
  const calls = [
    (t) => t.graphql("query { a }", { token: SEEDED }),
    (t) => t.graphql(`query { a(x: "${SEEDED}") }`),
    (t) => t.rest("POST", "repos/o/r/issues", { fields: { title: SEEDED } }),
    (t) => t.rest("POST", "repos/o/r/issues", { body: { body: `see ${SEEDED}` } }),
    (t) => t.rest("GET", `repos/o/r?access_token=${SEEDED}`),
  ];
  for (const call of calls) {
    const exec = fakeExec(ok());
    const scheduler = recordingScheduler();
    await assert.rejects(call(createTransport({ exec, scheduler, assertSendable: refuseSeeded })), /refused/);
    assert.equal(exec.calls.length, 0);
    assert.equal(scheduler.specs.length, 0);
  }
  const clean = fakeExec(ok());
  await createTransport({ exec: clean, scheduler: recordingScheduler(), assertSendable: refuseSeeded }).graphql("query { a }", { n: 1 });
  assert.equal(clean.calls.length, 1);
});

test("the real masker refuses a registered token before any process is spawned", async (t) => {
  const masker = createMasker({ dataDir: DATA_DIR, env: {}, minRules: 1, requireManifest: false });
  t.after(() => masker.close());
  await masker.register(SEEDED);
  const exec = fakeExec(ok());
  const transport = createTransport({ exec, scheduler: recordingScheduler(), assertSendable: (text) => masker.assertSendable(text) });
  await assert.rejects(transport.rest("POST", "repos/o/r/issues", { body: { body: `leak ${SEEDED}` } }), (error) => error.name === "SendRefused");
  assert.equal(exec.calls.length, 0);
  assert.equal((await transport.graphql("query { viewer { login } }")).status, 200);
});

test("a hook-path call fails within the hook wait limit on a far gate and never spawns", async () => {
  const kv = createMemoryKv();
  kv.set("gate:all", T0 + 5 * MINUTE);
  const { clock, scheduler } = realScheduler(kv);
  const exec = fakeExec(ok());
  await assert.rejects(transportOf(exec, { scheduler }).graphql("query { a }", {}, { hook: true, maxWaitMs: LIMITS.hookMaxWaitMs }), (error) => error instanceof RateLimited && error.exitCode === EXIT.notReady);
  assert.equal(exec.calls.length, 0);
  assert.ok(clock.slept() <= LIMITS.hookMaxWaitMs);
});

test("a write that met a 502 is sent once, a read three times", async () => {
  const bad = () => fakeExec(reply(http(502, {}, { message: "Bad Gateway" })));
  const writer = bad();
  await assert.rejects(transportOf(writer, { scheduler: realScheduler().scheduler }).rest("POST", "repos/o/r/issues", { body: { title: "x" } }), (error) => error.verdict === "server");
  assert.equal(writer.calls.length, 1);
  const reader = bad();
  await assert.rejects(transportOf(reader, { scheduler: realScheduler().scheduler }).rest("GET", "repos/o/r"), (error) => error.verdict === "server");
  assert.equal(reader.calls.length, 3);
});

test("a secondary limit sets a gate that the retry waits out", async () => {
  const { clock, scheduler } = realScheduler();
  const exec = fakeExec(reply(http(429, { "retry-after": "90" }, { message: "secondary" })), ok());
  assert.equal((await transportOf(exec, { scheduler }).rest("GET", "user")).attempts, 2);
  assert.ok(clock.now() - T0 >= 90 * SECOND);
  assert.ok(clock.sleeps.every((ms) => ms <= MINUTE));
});

test("a transport failure with no response says so with the first line of what gh printed", async () => {
  const exec = fakeExec(reply("", { status: 4, stderr: "gh: To use GitHub CLI, log in first\nsecond line" }));
  await assert.rejects(transportOf(exec).rest("GET", "user"), (error) => error.verdict === "transport" && error.status === 0 && error.message === "calmer: github answered no response: gh: To use GitHub CLI, log in first");
  const missing = fakeExec(reply("", { status: null, error: new Error("spawn gh ENOENT") }));
  await assert.rejects(transportOf(missing).rest("GET", "user"), /spawn gh ENOENT/);
});

test("a mutation and a non-GET call are writes, and a caller cannot downgrade them", async () => {
  const scheduler = recordingScheduler();
  const transport = createTransport({ exec: fakeExec(ok()), scheduler, assertSendable: allow });
  await transport.graphql("mutation { a }");
  await transport.graphql("query { a }");
  await transport.graphql("mutation { a }", {}, { write: false });
  await transport.rest("GET", "a");
  await transport.rest("head", "a");
  await transport.rest("PATCH", "a");
  await transport.rest("delete", "a", { write: false });
  assert.deepEqual(scheduler.specs.map((spec) => spec.write), [true, false, true, false, false, true, true]);
  assert.deepEqual(scheduler.specs.map((spec) => spec.resource), ["graphql", "graphql", "graphql", "core", "core", "core", "core"]);
  assert.equal(isMutation("query { search(query: \"mutation\") }"), true);
  assert.equal(isMutation("query { viewer { login } }"), false);
});

test("a named operation decides whether a GraphQL call is a write, so a read-only ping that carries every shipped document is a read", async () => {
  const scheduler = recordingScheduler();
  const exec = fakeExec(ok());
  const transport = createTransport({ exec, scheduler, assertSendable: allow });
  const ping = "query Ping { __typename }\nquery Read { viewer { login } }\nmutation Change { a }\nfragment F on User { login }";
  await transport.graphql(ping, {}, { operationName: "Ping" });
  await transport.graphql(ping, {}, { operationName: "Change" });
  await transport.graphql(ping, {}, { operationName: "Missing" });
  await transport.graphql(ping, {}, { operationName: "Ping", write: true });
  await transport.graphql(ping, {}, { operationName: "not a name" });
  await transport.graphql(`${ping}\nmutation Ping { b }`, {}, { operationName: "Ping" });
  await transport.graphql(ping);
  assert.deepEqual(scheduler.specs.map((spec) => spec.write), [false, true, true, true, true, true, true]);
  assert.equal(JSON.parse(exec.calls[0].options.input).operationName, "Ping");
  assert.equal("operationName" in JSON.parse(exec.calls[6].options.input), false);
  assert.equal("operationName" in scheduler.specs[0], false);
});

test("a comma, a comment or a string literal cannot make a mutation look like a read, and none of them hides a query", async () => {
  const scheduler = recordingScheduler();
  const transport = createTransport({ exec: fakeExec(ok()), scheduler, assertSendable: allow });
  const cases = [
    ['query Other { a },mutation Ping { b(body: " query Ping") }', true],
    ["query Ping { a },mutation Ping { b }", true],
    ["query Ping { a },mutation Change { b }", false],
    ["query,Ping { a }", false],
    ["query # the name follows\n Ping { a }", false],
    ["# mutation Ping { b }\nquery Ping { a }", false],
    ['query Ping { a(text: " mutation Ping") }', false],
    ['query Ping { a(text: """x" mutation Ping "y""") }', false],
  ];
  for (const [text] of cases) await transport.graphql(text, {}, { operationName: "Ping" });
  assert.deepEqual(scheduler.specs.map((spec) => spec.write), cases.map(([, write]) => write));
});

test("a path, a method or a field name that could become a gh flag is refused before anything runs", () => {
  const cases = [["GET", "--hostname=evil.example", {}], ["GET", "", {}], ["GET; rm", "user", {}], ["", "user", {}], ["GET", "user", { "a=b": "x" }], ["GET", "user", { "-x": "y" }], ["GET", "user", { "": "y" }]];
  for (const [method, path, fields] of cases) {
    const exec = fakeExec(ok());
    assert.throws(() => transportOf(exec).rest(method, path, { fields }), TypeError, `${method} ${path}`);
    assert.equal(exec.calls.length, 0);
  }
});

test("calls run under the gh login: no authorization header, no token, no App credential anywhere", async () => {
  const exec = fakeExec(ok());
  await transportOf(exec).rest("GET", "user");
  await transportOf(exec).graphql("query { viewer { login } }");
  for (const call of exec.calls) {
    assert.deepEqual(Object.keys(call.options.env).filter((name) => /token|auth|app/i.test(name)), []);
    assert.ok(!call.args.some((arg) => /authorization|token/i.test(arg)));
  }
  assert.doesNotMatch(readFileSync(TRANSPORT_FILE, "utf8"), /GITHUB_APP|GH_APP|APP_ID|PRIVATE_KEY|GH_TOKEN|GITHUB_TOKEN|Authorization|process\.env/);
});

test("a watch reads one GraphQL snapshot per poll through the scheduler", async () => {
  const { scheduler } = realScheduler();
  const exec = fakeExec(ok());
  const transport = transportOf(exec, { scheduler });
  for (let poll = 0; poll < 5; poll += 1) await transport.graphql("query($n:Int!){a(n:$n)}", { n: 5 });
  assert.equal(exec.calls.length, 5);
  assert.ok(exec.calls.every((call) => call.args[1] === "graphql"));
});
