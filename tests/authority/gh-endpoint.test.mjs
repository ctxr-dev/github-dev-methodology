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
    ["https://api.github.com?next=/repos/o/r", ""],
    ["https://api.github.com#/repos/o/r", ""],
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

test("dot segments, repeated slashes and escaped letters, digits and marks resolve to the route that a server reads", () => {
  const forms = [
    ["repos/o/r/pulls/5/./reviews", "repos/o/r/pulls/5/reviews"],
    ["repos/o/r/x/../pulls/5/reviews", "repos/o/r/pulls/5/reviews"],
    ["repos/o/r/pulls/5/reviews/.", "repos/o/r/pulls/5/reviews"],
    ["repos/o/r/pulls/5/reviews/x/..", "repos/o/r/pulls/5/reviews"],
    ["../../repos/o/r/rulesets/1", "repos/o/r/rulesets/1"],
    ["repos/o/r/../../../orgs/o/rulesets/1", "orgs/o/rulesets/1"],
    ["./graphql", "graphql"],
    ["repos//o///r/rulesets/1", "repos/o/r/rulesets/1"],
    ["repos/o/r/pulls/5/%72eviews", "repos/o/r/pulls/5/reviews"],
    ["%72epos/o/r/rulesets/1", "repos/o/r/rulesets/1"],
    ["repos/o/r/rulesets/%31", "repos/o/r/rulesets/1"],
    ["repos/o/r/pulls/5/%2e/reviews", "repos/o/r/pulls/5/reviews"],
    ["repos/o/r/x/%2e%2E/pulls/5/reviews", "repos/o/r/pulls/5/reviews"],
    ["repos/o/r/pulls/5/rev%69ews?x=%72", "repos/o/r/pulls/5/reviews"],
    ["https://api.github.com/repos/o/r/x/../rulesets/1", "repos/o/r/rulesets/1"],
    ["https://ghe.example.com/api/v3/../graphql", "graphql"],
    ["https://ghe.example.com/api/%76%33/repos/o/r/rulesets/1", "repos/o/r/rulesets/1"],
    ["repos/%4Fwner/r/rulesets/1", "repos/Owner/r/rulesets/1"],
    ["repos/o/r%5F2/%7Ex/%2Dy", "repos/o/r_2/~x/-y"],
  ];
  for (const [form, route] of forms) assert.equal(endpointOf(form), route, form);
});

test("an escaped slash, an escaped percent sign and a malformed escape stay as written", () => {
  const forms = [
    ["repos/o/r%2Fpulls/5/reviews", "repos/o/r%2Fpulls/5/reviews"],
    ["repos/o/r/pulls/5/reviews%3Fx", "repos/o/r/pulls/5/reviews%3Fx"],
    ["repos/o/r/%252e%252e/rulesets/1", "repos/o/r/%252e%252e/rulesets/1"],
    ["repos/o/r/pulls/5/%zzreviews", "repos/o/r/pulls/5/%zzreviews"],
    ["repos/o/r/pulls/5/%7reviews", "repos/o/r/pulls/5/%7reviews"],
    ["repos/o/r/%C3%A9/rulesets/1", "repos/o/r/%C3%A9/rulesets/1"],
  ];
  for (const [form, route] of forms) assert.equal(endpointOf(form), route, form);
});
