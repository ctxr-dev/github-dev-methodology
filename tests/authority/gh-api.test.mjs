import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_BODY_CHARS, decidingField, readApi } from "../../plugins/calmer/skills/calmer/scripts/core/authority/gh-api.mjs";
import { readApi as readOperation } from "../../plugins/calmer/skills/calmer/scripts/core/authority/gh-operations.mjs";
import { unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";

const commandOf = (text) => unwrap(text).units[0].call.segments[0].commands[0];
const apiOf = (text, context = {}) => readApi(commandOf(text), context);
const files = (table) => ({ cwd: "/work/repo", readFile: (path) => table[path] ?? { kind: "unreadable" } });
const file = (text) => ({ kind: "file", text });

test("the endpoint, the method and the fields of a plain call are read", () => {
  const api = apiOf("gh api repos/o/r/issues -f title=x -F n=5");
  assert.equal(api.endpoint, "repos/o/r/issues");
  assert.equal(api.method, "POST");
  assert.deepEqual([...api.fields.values()].map((field) => [field.name, field.text, field.readable]), [["title", "x", true], ["n", "5", true]]);
});

test("a read is a GET, a method option wins, and a leading slash and a query string are cut", () => {
  assert.equal(apiOf("gh api /repos/o/r/issues?state=open").endpoint, "repos/o/r/issues");
  assert.equal(apiOf("gh api repos/o/r/issues").method, "GET");
  assert.equal(apiOf("gh api -X patch repos/o/r/issues/comments/9 -f body=x").method, "PATCH");
  assert.equal(apiOf("gh api --method DELETE repos/o/r/rulesets/7").method, "DELETE");
});

test("a typed field reads a file and a raw field keeps the at sign as text", () => {
  const context = files({ f: file("hello") });
  assert.deepEqual(apiOf("gh api graphql -F query=@f", context).fields.get("query"), { name: "query", readable: true, text: "hello" });
  assert.deepEqual(apiOf("gh api graphql -f query=@f", context).fields.get("query"), { name: "query", readable: true, text: "@f" });
});

test("a field that the shell builds, a missing file, standard input and a file over the limit are unreadable", () => {
  const context = files({ big: file("x".repeat(MAX_BODY_CHARS + 1)), edge: file("x".repeat(MAX_BODY_CHARS)) });
  assert.equal(apiOf("gh api graphql -f query=$Q", context).fields.get("query").readable, false);
  assert.equal(apiOf("gh api graphql -f query=$(cat f)", context).fields.get("query").readable, false);
  assert.equal(apiOf("gh api graphql -F query=@missing", context).fields.get("query").readable, false);
  assert.equal(apiOf("gh api graphql -F query=@-", context).fields.get("query").readable, false);
  assert.equal(apiOf("gh api graphql -F query=@big", context).fields.get("query").readable, false);
  assert.equal(apiOf("gh api graphql -F query=@edge", context).fields.get("query").readable, true);
  assert.equal(apiOf("gh api graphql -F query=@f").fields.get("query").readable, false);
});

test("an input body is parsed as one JSON object and any other body is unreadable", () => {
  const context = files({ ok: file('{"event":"APPROVE","n":5}'), list: file("[1]"), bad: file("{nope") });
  const ok = apiOf("gh api repos/o/r/pulls/5/reviews --input ok", context);
  assert.equal(ok.method, "POST");
  assert.deepEqual([...ok.fields.values()].map((field) => [field.name, field.text]), [["event", "APPROVE"], ["n", "5"]]);
  assert.equal(ok.bodyUnreadable, false);
  for (const text of ["gh api x --input list", "gh api x --input bad", "gh api x --input -", "gh api x --input missing", "gh api x --input $F"]) assert.equal(apiOf(text, context).bodyUnreadable, true, text);
});

test("a field given on the command line wins over the same key in the body", () => {
  const api = apiOf("gh api x -f event=COMMENT --input ok", files({ ok: file('{"event":"APPROVE"}') }));
  assert.equal(api.fields.get("event").text, "COMMENT");
});

test("a deciding field is absent, read, or unreadable because the body is", () => {
  const read = apiOf("gh api repos/o/r/pulls/5/reviews -f event=COMMENT");
  assert.equal(decidingField(read, "event").text, "COMMENT");
  assert.equal(decidingField(read, "enforcement"), null);
  const blind = apiOf("gh api repos/o/r/pulls/5/reviews --input -");
  assert.equal(decidingField(blind, "event").readable, false);
});

test("a full URL, a GitHub Enterprise URL, a shouted scheme, a fragment, dot segments and escaped letters give the endpoint of the plain call, in both readers", () => {
  const route = "repos/o/r/pulls/5/reviews";
  const spellings = [
    "https://api.github.com/repos/o/r/pulls/5/reviews",
    "HTTPS://API.GITHUB.COM/repos/o/r/pulls/5/reviews",
    "https://user:pw@api.github.com:443/repos/o/r/pulls/5/reviews?x=1",
    "https://ghe.example.com/api/v3/repos/o/r/pulls/5/reviews",
    "/repos/o/r/pulls/5/reviews#note",
    "repos/o/r/pulls/5/./reviews",
    "repos/o/r/x/../pulls/5/reviews",
    "repos//o/r/pulls/5/reviews",
    "repos/o/r/pulls/5/%72eviews",
    "https://api.github.com/repos/o/r/x/%2e%2E/pulls/5/reviews",
  ];
  for (const spelling of spellings) {
    const text = `gh api -X POST '${spelling}' -f event=APPROVE`;
    assert.equal(apiOf(text).endpoint, route, spelling);
    assert.equal(readOperation(commandOf(text)).endpoint, route, spelling);
  }
});

test("a GraphQL URL of GitHub or of a GitHub Enterprise Server is the graphql endpoint, in both readers", () => {
  for (const spelling of ["https://api.github.com/graphql", "https://ghe.example.com/api/graphql", "graphql#note", "/graphql?x=1", "./graphql", "x/../graphql", "https://ghe.example.com/api/v3/../graphql"]) {
    const text = `gh api '${spelling}' -f query='mutation { x }'`;
    assert.equal(apiOf(text).endpoint, "graphql", spelling);
    assert.equal(readOperation(commandOf(text)).endpoint, "graphql", spelling);
    assert.notEqual(readOperation(commandOf(text)).graphql, null, spelling);
  }
});

test("a call with no endpoint has the empty endpoint in the row reader and none in the operation reader", () => {
  assert.equal(apiOf("gh api -X POST").endpoint, "");
  assert.equal(readOperation(commandOf("gh api -X POST")).endpoint, null);
});
