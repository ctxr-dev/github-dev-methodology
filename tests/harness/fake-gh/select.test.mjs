import assert from "node:assert/strict";
import { test } from "node:test";
import { argumentsOf, parseOperation, pick, rootField } from "../../helpers/fake-gh/select.mjs";

const SOURCE = {
  viewer: { login: "octo", id: "U1", __typename: "User", extra: "not asked" },
  repository: { name: "r", issues: { totalCount: 2, nodes: [{ number: 1, title: "a", labels: { nodes: [{ name: "x" }] } }, { number: 2, title: "b", labels: { nodes: [] } }] }, owner: null },
};
const run = (query, variables = {}) => {
  const { selections, fragments } = parseOperation(query);
  return pick(selections, SOURCE, { fragments, variables });
};

test("only the asked fields come back and a missing field is null", () => {
  assert.deepEqual(run("query { viewer { login id nope } }"), { viewer: { login: "octo", id: "U1", nope: null } });
});

test("an alias renames the key and a list is read item by item", () => {
  assert.deepEqual(run("query { r: repository { issues { total: totalCount nodes { n: number labels { nodes { name } } } } owner { login } } }"), {
    r: { issues: { total: 2, nodes: [{ n: 1, labels: { nodes: [{ name: "x" }] } }, { n: 2, labels: { nodes: [] } }] }, owner: null },
  });
});

test("__typename, inline fragments and named fragments follow the type of the source", () => {
  assert.deepEqual(run("query { viewer { __typename ... on User { login } ... on Bot { botOnly } } }"), { viewer: { __typename: "User", login: "octo" } });
  assert.deepEqual(run("query Q { viewer { ...Who } } fragment Who on User { login id }"), { viewer: { login: "octo", id: "U1" } });
});

test("arguments are read as values, variables and enums", () => {
  const { selections } = parseOperation("query Q($n: Int!, $o: String!) { repository(owner: $o, name: \"r\", first: 5, states: [OPEN], flag: true, none: null, ratio: -1.5) { name } }");
  assert.deepEqual(argumentsOf(selections[0], { n: 3, o: "acme" }), { owner: "acme", name: "r", first: 5, states: ["OPEN"], flag: true, none: null, ratio: -1.5 });
});

test("the root field is found by name and by alias", () => {
  const { selections } = parseOperation("query { me: viewer { login } repository { name } }");
  assert.equal(rootField(selections, "viewer").alias, "me");
  assert.equal(rootField(selections, "repository").alias, null);
  assert.equal(rootField(selections, "nothing"), null);
});

test("directives and nested argument objects are skipped", () => {
  assert.deepEqual(run("query { viewer @include(if: true) { login } repository(filter: {a: [1, 2], b: \"}\"}) { name } }"), { viewer: { login: "octo" }, repository: { name: "r" } });
});
