import assert from "node:assert/strict";
import { test } from "node:test";
import { parseApiArgs } from "../../helpers/fake-gh/args.mjs";
import { buildRequest } from "../../helpers/fake-gh/request.mjs";
import { loadHandlers, respond } from "../../helpers/fake-gh/router.mjs";
import { jsonResponse, matchPath } from "../../helpers/fake-gh/routes.mjs";
import { emptyWorld } from "../../helpers/fake-gh/world.mjs";
import { tmpDir, writeFiles } from "../../seams/lib/tmp.mjs";

const request = (...args) => buildRequest(parseApiArgs(args), { env: {}, readFile: () => "", stdin: "" });
const user = { operation: "user", match: (req) => req.method === "GET" && req.path === "/user", handle: () => jsonResponse(200, { login: "octo" }) };
const created = { operation: "created", match: (req) => req.method === "POST" && req.path === "/things", handle: () => jsonResponse(201, { id: 1 }) };
const free = { operation: "free", match: (req) => req.path === "/rate_limit", handle: () => ({ ...jsonResponse(200, { resources: {} }), free: true }) };
const viewer = { operation: "viewer", match: (req) => req.graphql?.roots.includes("viewer"), handle: () => jsonResponse(200, { data: { viewer: { login: "octo" } } }) };
const handlers = [user, created, free, viewer];
const call = (world, ...args) => respond({ request: request(...args), world, handlers });

test("a matched handler answers with the default headers and the rate-limit headers of its resource", () => {
  const world = emptyWorld();
  const { response, handler } = call(world, "/user");
  assert.equal(handler, "user");
  assert.equal(response.status, 200);
  assert.equal(response.bodyText, '{"login":"octo"}');
  assert.equal(response.headers["content-type"], "application/json; charset=utf-8");
  assert.equal(response.headers["x-ratelimit-limit"], "5000");
  assert.equal(response.headers["x-ratelimit-remaining"], "4999");
  assert.equal(response.headers["x-ratelimit-used"], "1");
  assert.equal(response.headers["x-ratelimit-resource"], "core");
  assert.match(response.headers["x-ratelimit-reset"], /^\d{10}$/);
  assert.match(response.headers["x-github-request-id"], /^FAKE:\d+$/);
  assert.equal(response.headers.date, "Thu, 01 Jan 2026 00:00:01 GMT");
  assert.equal(response.proto, "HTTP/2.0");
});

test("rest and graphql calls use their own counters and a free call uses none", () => {
  const world = emptyWorld();
  call(world, "/user");
  call(world, "/user");
  assert.equal(call(world, "graphql", "-f", "query={ viewer { login } }").response.headers["x-ratelimit-remaining"], "4999");
  assert.equal(call(world, "graphql", "-f", "query={ viewer { login } }").response.headers["x-ratelimit-resource"], "graphql");
  assert.equal(call(world, "/rate_limit").response.headers["x-ratelimit-remaining"], "4998");
  assert.equal(call(world, "/user").response.headers["x-ratelimit-remaining"], "4997");
});

test("an unknown rest route answers the 404 that GitHub sends and an unknown graphql operation answers an error", () => {
  const rest = call(emptyWorld(), "/nope");
  assert.equal(rest.handler, null);
  assert.equal(rest.response.status, 404);
  assert.deepEqual(JSON.parse(rest.response.bodyText), { message: "Not Found", documentation_url: "https://docs.github.com/rest", status: "404" });
  const graphql = call(emptyWorld(), "graphql", "-f", "query=query Other { repository(owner: \"o\", name: \"r\") { id } }");
  assert.equal(graphql.response.status, 200);
  assert.match(JSON.parse(graphql.response.bodyText).errors[0].message, /no handler for the graphql operation Other/);
});

test("an exhausted rest counter answers the primary-limit 403 and graphql answers a RATE_LIMITED error", () => {
  const world = emptyWorld({ viewer: { id: 7 }, rate: { core: { limit: 5000, remaining: 0, reset: 1767225600 }, graphql: { limit: 5000, remaining: 0, reset: 1767225600 } } });
  const rest = call(world, "/user").response;
  assert.equal(rest.status, 403);
  assert.equal(rest.headers["x-ratelimit-remaining"], "0");
  assert.equal(JSON.parse(rest.bodyText).message, "API rate limit exceeded for user ID 7.");
  const graphql = call(world, "graphql", "-f", "query={ viewer { login } }").response;
  assert.equal(graphql.status, 200);
  assert.equal(JSON.parse(graphql.bodyText).errors[0].type, "RATE_LIMITED");
});

test("an injected secondary limit answers 403 with retry-after and the rate headers, costs nothing and is used once", () => {
  const world = emptyWorld({ faults: [{ kind: "secondary-limit", when: { method: "POST", path: "/things" }, times: 1, retryAfter: 90 }] });
  assert.equal(call(world, "/user").response.status, 200);
  const limited = call(world, "/things", "-f", "a=1");
  assert.equal(limited.fault, "secondary-limit");
  assert.equal(limited.response.status, 403);
  assert.equal(limited.response.headers["retry-after"], "90");
  assert.equal(limited.response.headers["x-ratelimit-remaining"], "4999");
  assert.match(JSON.parse(limited.response.bodyText).message, /^You have exceeded a secondary rate limit\./);
  assert.equal(call(world, "/things", "-f", "a=1").response.status, 201);
  assert.deepEqual(world.faults, []);
});

test("status, graphql-errors and raw faults answer as declared", () => {
  const world = emptyWorld({ faults: [
    { kind: "status", status: 502, body: { message: "Server Error" }, times: 1 },
    { kind: "graphql-errors", data: { viewer: null }, errors: [{ type: "NOT_FOUND", path: ["viewer"], message: "gone" }], times: 1 },
    { kind: "raw", status: 200, headers: { "content-type": "text/plain" }, bodyText: "plain\n", times: 1 },
  ] });
  assert.equal(call(world, "/user").response.status, 502);
  const partial = call(world, "graphql", "-f", "query={ viewer { login } }").response;
  assert.deepEqual(JSON.parse(partial.bodyText), { data: { viewer: null }, errors: [{ type: "NOT_FOUND", path: ["viewer"], message: "gone" }] });
  assert.deepEqual(call(world, "/user").response, { status: 200, proto: "HTTP/2.0", headers: { "content-type": "text/plain" }, bodyText: "plain\n" });
});

test("a fault applies only to the calls its when clause names", () => {
  const faults = (when) => emptyWorld({ faults: [{ kind: "status", status: 500, body: {}, times: 1, when }] });
  assert.equal(call(faults({ method: "POST" }), "/user").response.status, 200);
  assert.equal(call(faults({ path: "/other" }), "/user").response.status, 200);
  assert.equal(call(faults({ pathPattern: "^/us" }), "/user").response.status, 500);
  assert.equal(call(faults({ operation: "Other" }), "graphql", "-f", "query=query Other { viewer { login } }").response.status, 500);
  assert.equal(call(faults({ operation: "Other" }), "graphql", "-f", "query=query Same { viewer { login } }").response.status, 200);
  assert.equal(call(faults(undefined), "/user").response.status, 500);
});

test("a get that repeats its etag answers 304 and costs nothing, and a changed body answers 200 again", () => {
  const world = emptyWorld();
  const first = call(world, "/user").response;
  assert.match(first.headers.etag, /^W\/"[0-9a-f]{32}"$/);
  const again = call(world, "/user", "-H", `If-None-Match: ${first.headers.etag}`).response;
  assert.deepEqual({ status: again.status, bodyText: again.bodyText, etag: again.headers.etag, remaining: again.headers["x-ratelimit-remaining"] }, { status: 304, bodyText: "", etag: first.headers.etag, remaining: "4999" });
  const other = respond({ request: request("/user", "-H", `If-None-Match: ${first.headers.etag}`), world, handlers: [{ ...user, handle: () => jsonResponse(200, { login: "changed" }) }] }).response;
  assert.equal(other.status, 200);
});

test("path patterns give their named parts and refuse a different shape", () => {
  assert.deepEqual(matchPath("/repos/:owner/:repo/pulls/:number", "/repos/o/r/pulls/5"), { owner: "o", repo: "r", number: "5" });
  assert.equal(matchPath("/repos/:owner/:repo", "/repos/o/r/pulls"), null);
  assert.equal(matchPath("/user", "/user/"), null);
});

test("handlers are found by file name and each must carry its own file name as its operation", async (t) => {
  const dir = tmpDir(t);
  writeFiles(dir, {
    "alpha.mjs": 'export const operation = "alpha"; export const match = () => false; export const handle = () => null;\n',
    "beta.mjs": 'export const operation = "beta"; export const match = () => false; export const handle = () => null;\n',
    "notes.txt": "ignored\n",
  });
  assert.deepEqual((await loadHandlers(dir)).map((handler) => handler.operation), ["alpha", "beta"]);
  const renamed = tmpDir(t);
  writeFiles(renamed, { "gamma.mjs": 'export const operation = "delta"; export const match = () => false; export const handle = () => null;\n' });
  await assert.rejects(loadHandlers(renamed), /gamma\.mjs must export operation "gamma"/);
  const partial = tmpDir(t);
  writeFiles(partial, { "epsilon.mjs": 'export const operation = "epsilon";\n' });
  await assert.rejects(loadHandlers(partial), /epsilon\.mjs must export match and handle/);
});
