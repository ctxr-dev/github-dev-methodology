import assert from "node:assert/strict";
import { test } from "node:test";
import { canonicalHeader, render, statusText } from "../../helpers/fake-gh/render.mjs";

const json = (status, body, headers = {}) => ({ status, proto: "HTTP/2.0", headers: { "content-type": "application/json; charset=utf-8", ...headers }, bodyText: typeof body === "string" ? body : JSON.stringify(body) });
const show = (response, options = {}) => render(response, { include: false, silent: false, graphql: false, ...options });

test("a success prints the body only, and with -i the status line, the sorted headers and a blank line come first", () => {
  assert.deepEqual(show(json(200, { a: 1 })), { stdout: '{"a":1}', stderr: "", exit: 0 });
  const out = show(json(200, { a: 1 }, { "x-ratelimit-remaining": "4999", etag: 'W/"x"' }), { include: true });
  assert.equal(out.stdout, 'HTTP/2.0 200 OK\nContent-Type: application/json; charset=utf-8\r\nEtag: W/"x"\r\nX-Ratelimit-Remaining: 4999\r\n\r\n{"a":1}');
  assert.equal(out.exit, 0);
});

test("a 204 prints no body, with or without -i, and is a success", () => {
  const response = { status: 204, proto: "HTTP/2.0", headers: {}, bodyText: "" };
  assert.deepEqual(show(response), { stdout: "", stderr: "", exit: 0 });
  assert.deepEqual(show(response, { include: true }), { stdout: "HTTP/2.0 204 No Content\n\r\n", stderr: "", exit: 0 });
});

test("an error with a message prints the body and the message with its status, and exits 1", () => {
  const out = show(json(404, { message: "Not Found", documentation_url: "https://docs.github.com/rest" }));
  assert.equal(out.stdout, '{"message":"Not Found","documentation_url":"https://docs.github.com/rest"}');
  assert.equal(out.stderr, "gh: Not Found (HTTP 404)\n");
  assert.equal(out.exit, 1);
});

test("a 304 is an error with no message: the status goes to stderr, the headers still print with -i, and the exit is 1", () => {
  const out = show({ status: 304, proto: "HTTP/2.0", headers: { etag: 'W/"a"' }, bodyText: "" }, { include: true });
  assert.deepEqual(out, { stdout: 'HTTP/2.0 304 Not Modified\nEtag: W/"a"\r\n\r\n', stderr: "gh: HTTP 304\n", exit: 1 });
});

test("the message of an error wins over its errors array and a body without a message gives the status", () => {
  assert.equal(show(json(422, { message: "Validation Failed", errors: [{ message: "x" }] })).stderr, "gh: Validation Failed (HTTP 422)\n");
  assert.equal(show(json(500, "<html>oops</html>", { "content-type": "text/html" })).stderr, "gh: HTTP 500\n");
  assert.equal(show(json(403, "{}")).stderr, "gh: HTTP 403\n");
  assert.equal(show(json(400, { errors: [{ message: "a" }, { message: "b" }, "c"] })).stderr, "gh: a\nb\nc\n");
  assert.equal(show(json(400, { errors: "boom" })).stderr, "gh: boom\n");
  assert.equal(show(json(400, { errors: "boom", message: "msg" })).stderr, "gh: boom (msg)\n");
});

test("a graphql answer with errors exits 1 even when the status is 200 and joins the messages", () => {
  const partial = { data: { a: { id: 1 }, b: null }, errors: [{ type: "NOT_FOUND", path: ["b"], message: "Could not resolve" }] };
  const out = show(json(200, partial), { graphql: true });
  assert.equal(out.stdout, JSON.stringify(partial));
  assert.equal(out.stderr, "gh: Could not resolve\n");
  assert.equal(out.exit, 1);
  assert.equal(show(json(200, { errors: [{ message: "first" }, { message: "second" }] }), { graphql: true }).stderr, "gh: first\nsecond\n");
  assert.deepEqual(show(json(200, { data: { viewer: { login: "x" } } }), { graphql: true }), { stdout: '{"data":{"viewer":{"login":"x"}}}', stderr: "", exit: 0 });
});

test("an error list is only read for a graphql call or for an error status", () => {
  assert.deepEqual(show(json(200, { errors: [{ message: "late" }] })), { stdout: '{"errors":[{"message":"late"}]}', stderr: "", exit: 0 });
});

test("--silent drops the body and keeps the headers and the error line", () => {
  assert.deepEqual(show(json(200, { a: 1 }), { silent: true, include: true }), { stdout: "HTTP/2.0 200 OK\nContent-Type: application/json; charset=utf-8\r\n\r\n", stderr: "", exit: 0 });
  assert.deepEqual(show(json(404, { message: "Not Found" }), { silent: true }), { stdout: "", stderr: "gh: Not Found (HTTP 404)\n", exit: 1 });
});

test("header names are canonical and the status text is the Go text", () => {
  assert.equal(canonicalHeader("x-ratelimit-remaining"), "X-Ratelimit-Remaining");
  assert.equal(canonicalHeader("ETAG"), "Etag");
  assert.equal(canonicalHeader("retry-after"), "Retry-After");
  assert.equal(statusText(422), "Unprocessable Entity");
  assert.equal(statusText(418), "I'm a Teapot");
  assert.equal(statusText(599), "");
});
