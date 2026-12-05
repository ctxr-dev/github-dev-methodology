import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runFakeGh } from "../../helpers/fake-gh/cli.mjs";
import { createFakeGh } from "../../helpers/fake-gh/install.mjs";
import { nodeId, readFixture, seedWorld } from "../../helpers/fake-gh/seed.mjs";

const HANDLERS = new URL("../../helpers/fake-gh/handlers/", import.meta.url).pathname;
const SLUG = "acme/widgets";

function setUp(t, options = {}) {
  const fake = createFakeGh(t, { world: seedWorld({ viewer: { login: "octo", id: 7, name: "Octo" }, repos: [SLUG], ...options }) });
  const call = async (...argv) => {
    const out = await runFakeGh({ argv, env: fake.env, cwd: "/", readFile: (path) => readFileSync(path, "utf8"), handlersDir: HANDLERS });
    return { ...out, json: out.stdout.trim().startsWith("{") || out.stdout.trim().startsWith("[") ? JSON.parse(out.stdout) : null };
  };
  return { fake, call };
}

test("the node id follows the legacy form that GitHub shows", () => {
  assert.equal(nodeId("User", 1), "MDQ6VXNlcjE=");
  assert.equal(nodeId("Repository", 100), "MDEwOlJlcG9zaXRvcnkxMDA=");
  assert.equal(nodeId("Organization", 10), "MDEyOk9yZ2FuaXphdGlvbjEw");
});

test("rate_limit is free, reports every resource and shows what other calls spent", async (t) => {
  const { call } = setUp(t);
  await call("api", "/user");
  await call("api", "graphql", "-f", "query=query Who { viewer { login } }");
  const first = await call("api", "-i", "/rate_limit");
  const second = await call("api", "/rate_limit");
  assert.deepEqual(second.json.resources.core, { limit: 5000, used: 1, remaining: 4999, reset: second.json.resources.core.reset });
  assert.deepEqual([second.json.resources.graphql.used, second.json.resources.search.limit], [1, 30]);
  assert.deepEqual(second.json.rate, second.json.resources.core);
  assert.match(first.stdout, /X-Ratelimit-Remaining: 4999\r\n/);
});

test("GET /user answers from the viewer of the world and a graphql viewer answers only the asked fields", async (t) => {
  const { call } = setUp(t);
  const rest = await call("api", "/user");
  assert.deepEqual([rest.json.login, rest.json.id, rest.json.node_id, rest.json.name, rest.json.html_url], ["octo", 7, nodeId("User", 7), "Octo", "https://github.com/octo"]);
  const graphql = await call("api", "graphql", "-f", "query=query Who { me: viewer { login id databaseId __typename } }");
  assert.deepEqual(graphql.json, { data: { me: { login: "octo", id: nodeId("User", 7), databaseId: 7, __typename: "User" } } });
});

test("GET /repos answers the repository of the world and 404 for the others", async (t) => {
  const { call } = setUp(t, { repos: [{ slug: SLUG, record: { default_branch: "trunk", delete_branch_on_merge: true, permissions: { admin: true, maintain: true, push: true, triage: true, pull: true } } }] });
  const found = await call("api", `repos/${SLUG}`);
  assert.deepEqual(
    [found.json.full_name, found.json.default_branch, found.json.delete_branch_on_merge, found.json.permissions.admin, found.json.owner.login, found.json.node_id === nodeId("Repository", found.json.id)],
    [SLUG, "trunk", true, true, "acme", true],
  );
  const missing = await call("api", "repos/acme/missing");
  assert.deepEqual([missing.exit, missing.stderr], [1, "gh: Not Found (HTTP 404)\n"]);
});

test("a graphql repository query answers by variable or literal and reports a missing one as a partial error", async (t) => {
  const { call } = setUp(t);
  const query = "query Repo($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { nameWithOwner defaultBranchRef { name } viewerPermission owner { login } } }";
  const found = await call("api", "graphql", "-f", `query=${query}`, "-f", "owner=acme", "-f", "name=widgets");
  assert.deepEqual(found.json.data.repository, { nameWithOwner: SLUG, defaultBranchRef: { name: "main" }, viewerPermission: "WRITE", owner: { login: "acme" } });
  const literal = await call("api", "graphql", "-f", 'query=query { repository(owner: "acme", name: "widgets") { isPrivate } }');
  assert.deepEqual(literal.json.data.repository, { isPrivate: true });
  const missing = await call("api", "graphql", "-f", `query=${query}`, "-f", "owner=acme", "-f", "name=nope");
  assert.equal(missing.exit, 1);
  assert.deepEqual(missing.json, { data: { repository: null }, errors: [{ type: "NOT_FOUND", message: "Could not resolve to a Repository with the name 'acme/nope'.", path: ["repository"] }] });
});

test("the fixture templates say that they are hand-written until recordings replace them", () => {
  for (const name of ["rest/user.json", "rest/repo.json", "graphql/viewer.json", "graphql/repository.json"]) {
    const fixture = readFixture(name);
    assert.equal(fixture.provenance.source, "hand-written", name);
    assert.ok(fixture.provenance.reason.length > 20, name);
  }
});

test("a repository with no permissions fields reads as READ", async (t) => {
  const { call } = setUp(t, { repos: [{ slug: SLUG, record: { permissions: { admin: false, maintain: false, push: false, triage: false, pull: true } } }] });
  const out = await call("api", "graphql", "-f", 'query=query { repository(owner: "acme", name: "widgets") { viewerPermission } }');
  assert.equal(out.json.data.repository.viewerPermission, "READ");
});

test("a repository query that selects a pull request is left to the handler of that read and is never answered as a bare repository", async (t) => {
  const { call } = setUp(t);
  for (const field of ["pullRequest(number: 1) { number }", "pullRequests(first: 5, headRefName: \"feat/x\") { nodes { number } }"]) {
    const out = await call("api", "graphql", "-f", `query=query { repository(owner: "acme", name: "widgets") { ${field} } }`);
    assert.equal(out.exit, 1, field);
    assert.equal(out.json.errors[0].type, "NOT_IMPLEMENTED", field);
    assert.match(out.json.errors[0].message, /no handler for the graphql operation/, field);
  }
});
