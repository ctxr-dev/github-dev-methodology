import assert from "node:assert/strict";
import { test } from "node:test";
import { endpointOf } from "../../plugins/calmer/skills/calmer/scripts/core/authority/gh-endpoint.mjs";

test("a plain route is kept, and leading and trailing slashes, a query and a fragment are cut", () => {
  assert.equal(endpointOf("repos/o/r/issues"), "repos/o/r/issues");
  assert.equal(endpointOf("/repos/o/r/issues"), "repos/o/r/issues");
  assert.equal(endpointOf("//repos/o/r/issues"), "repos/o/r/issues");
  assert.equal(endpointOf("repos/o/r/issues?state=open&page=2"), "repos/o/r/issues");
  assert.equal(endpointOf("repos/o/r/pulls/5/reviews#note"), "repos/o/r/pulls/5/reviews");
  assert.equal(endpointOf("repos/o/r/pulls?a=1#note"), "repos/o/r/pulls");
  assert.equal(endpointOf("graphql#x"), "graphql");
  assert.equal(endpointOf(""), "");
  assert.equal(endpointOf("repos/o/r/pulls/5/reviews/"), "repos/o/r/pulls/5/reviews");
  assert.equal(endpointOf("/repos/o/r/pulls/5/reviews///?x=1"), "repos/o/r/pulls/5/reviews");
  assert.equal(endpointOf("https://ghe.example.com/api/graphql/"), "graphql");
  assert.equal(endpointOf("/"), "");
  assert.equal(endpointOf("repos/o//r"), "repos/o//r");
});

test("a full URL is the route that its host serves, whatever the case of the scheme and whatever sits before the host", () => {
  const forms = [
    ["https://api.github.com/repos/o/r/pulls/5/reviews", "repos/o/r/pulls/5/reviews"],
    ["http://api.github.com/repos/o/r/rulesets/1", "repos/o/r/rulesets/1"],
    ["HTTPS://API.GITHUB.COM/repos/o/r/rulesets/1", "repos/o/r/rulesets/1"],
    ["https://user:pw@api.github.com:443/repos/o/r/rulesets/1", "repos/o/r/rulesets/1"],
    ["https://api.github.com/repos/o/r/pulls/5/reviews?x=1#y", "repos/o/r/pulls/5/reviews"],
    ["https://api.example.ghe.com/repos/o/r/issues", "repos/o/r/issues"],
    ["https://api.github.com/graphql", "graphql"],
    ["https://api.github.com/graphql?x=1", "graphql"],
    ["https://api.github.com", ""],
    ["https://api.github.com/", ""],
  ];
  for (const [form, route] of forms) assert.equal(endpointOf(form), route, form);
});

test("a GitHub Enterprise Server URL is read without the mount path of its API", () => {
  assert.equal(endpointOf("https://ghe.example.com/api/v3/repos/o/r/rulesets/1"), "repos/o/r/rulesets/1");
  assert.equal(endpointOf("https://ghe.example.com/api/v3/orgs/o/rulesets/1"), "orgs/o/rulesets/1");
  assert.equal(endpointOf("HTTP://ghe.example.com:8443/api/v3/repos/o/r/pulls/5/merge?x=1"), "repos/o/r/pulls/5/merge");
  assert.equal(endpointOf("https://ghe.example.com/api/graphql"), "graphql");
});

test("a mount path is cut only from a URL and only as a whole prefix, so a route that only looks like one stays", () => {
  assert.equal(endpointOf("api/v3/repos/o/r/issues"), "api/v3/repos/o/r/issues");
  assert.equal(endpointOf("/api/graphql"), "api/graphql");
  assert.equal(endpointOf("https://ghe.example.com/api/v30/repos/o/r"), "api/v30/repos/o/r");
  assert.equal(endpointOf("https://ghe.example.com/api/graphqlx"), "api/graphqlx");
  assert.equal(endpointOf("https://ghe.example.com/api/graphql/x"), "api/graphql/x");
  assert.equal(endpointOf("https://ghe.example.com/repos/o/r/contents/api/v3/x"), "repos/o/r/contents/api/v3/x");
  assert.equal(endpointOf("https://ghe.example.com/api/v3/api/v3/repos"), "api/v3/repos");
});
