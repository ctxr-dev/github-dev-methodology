import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDocument } from "../../helpers/fake-gh/graphql.mjs";

test("a named query gives its type, its name and its root fields", () => {
  assert.deepEqual(parseDocument("query PullRound($n: Int!) { repository(owner: \"o\", name: \"r\") { pullRequest(number: $n) { id } } viewer { login } }"), {
    type: "query", operation: "PullRound", roots: ["repository", "viewer"],
  });
});

test("a mutation and an anonymous query are told apart", () => {
  assert.deepEqual(parseDocument("mutation createIssue($input: CreateIssueInput!) { createIssue(input: $input) { issue { id } } }"), { type: "mutation", operation: "createIssue", roots: ["createIssue"] });
  assert.deepEqual(parseDocument("{ viewer { login } }"), { type: "query", operation: null, roots: ["viewer"] });
  assert.deepEqual(parseDocument("query { viewer { login id } }"), { type: "query", operation: null, roots: ["viewer"] });
});

test("an alias gives the field name and not the alias", () => {
  assert.deepEqual(parseDocument("query Q { me: viewer { login } other: repository(owner: \"a\", name: \"b\") { id } }").roots, ["viewer", "repository"]);
});

test("braces and parentheses inside strings, comments and arguments do not confuse the reader", () => {
  const text = "# leading { comment\nquery Q($a: String = \"}\") {\n  search(query: \"repo:o/r {x} (y)\", type: ISSUE) { issueCount }\n  # note }\n  viewer @include(if: true) { login }\n}";
  assert.deepEqual(parseDocument(text), { type: "query", operation: "Q", roots: ["search", "viewer"] });
});

test("a fragment defined before the operation is skipped and block strings are read", () => {
  const text = "fragment F on Issue { id title }\nquery Q { node(id: \"\"\"a }\"\"\") { ...F } }";
  assert.deepEqual(parseDocument(text), { type: "query", operation: "Q", roots: ["node"] });
});

test("text that is not a document gives no root field", () => {
  assert.deepEqual(parseDocument("not graphql at all"), { type: "query", operation: null, roots: [] });
  assert.deepEqual(parseDocument(""), { type: "query", operation: null, roots: [] });
});
