import assert from "node:assert/strict";
import { test } from "node:test";
import { ALLOWLIST, commandAllowed, graphqlAllowed, restAllowed } from "../../plugins/calmer/skills/calmer/scripts/core/drift/allowlist.mjs";

test("the allowlist has 16 lines, each with an id and a reason", () => {
  assert.equal(ALLOWLIST.length, 16);
  assert.equal(new Set(ALLOWLIST.map((line) => line.id)).size, 16);
  for (const line of ALLOWLIST) assert.ok(line.say.length > 0, line.id);
});

const ALLOWED = [
  ["gh", "--version"], ["gh", "api", "--help"], ["gh", "pr", "--help"], ["gh", "pr", "checks", "--help"], ["gh", "run", "rerun", "--help"],
  ["git", "--version"], ["git", "worktree", "add", "-h"], ["git", "merge-tree", "-h"], ["git", "worktree", "list", "--porcelain"],
  ["claude", "--version"], ["codex", "--version"], ["omp", "--version"],
  ["claude", "--help"], ["codex", "--help"], ["omp", "--help"],
  ["claude", "plugin", "validate", "/Users/me/some dir/plugin"],
  ["claude", "plugin", "--help"], ["claude", "plugin", "marketplace", "add", "--help"], ["codex", "plugin", "marketplace", "add", "--help"], ["omp", "plugin", "--help"],
  ["codex", "execpolicy", "check", "--rules", "/tmp/a b/calmer.rules", "gh", "pr", "merge", "5"],
];

test("every spelling that a row needs is allowed and names the line that allows it", () => {
  for (const argv of ALLOWED) {
    const verdict = commandAllowed(argv);
    assert.equal(verdict.allowed, true, argv.join(" "));
    assert.ok(ALLOWLIST.some((line) => line.id === verdict.line), argv.join(" "));
  }
});

const REFUSED = [
  ["gh", "auth", "token"], ["gh", "auth", "status"], ["gh", "auth", "--help"], ["gh", "auth", "token", "--help"],
  ["gh", "pr", "merge", "5"], ["gh", "pr", "merge", "--help", "5"], ["gh", "stack", "--help"], ["gh", "extension", "install", "x"], ["gh", "extension", "--help"],
  ["gh", "api", "-X", "POST", "x"], ["gh", "api", "graphql"], ["gh", "--help"], ["gh", "pr --help"], ["gh"], ["gh", "--version", "extra"],
  ["git", "push", "origin"], ["git", "push", "-h"], ["git", "worktree", "add", "x"], ["git", "worktree", "list"], ["git", "worktree", "remove", "-h"], ["git", "-C", "x", "--version"],
  ["git", "config", "--global", "user.name", "x"], ["git", "--version", "--build-options"],
  ["claude", "plugin", "install", "x"], ["claude", "plugin", "marketplace", "add", "x"], ["claude", "plugin", "validate"], ["claude", "plugin", "validate", "--fix"],
  ["claude", "-p", "hello"], ["claude", "--version", "-p", "x"], ["claude", "plugin", "--help", "extra"],
  ["codex", "plugin", "add", "x"], ["codex", "exec", "hello"], ["codex", "execpolicy", "check"], ["codex", "execpolicy", "check", "--rules"], ["codex", "execpolicy", "check", "--rules", "-x", "gh"],
  ["codex", "execpolicy", "check", "--rules", "f", "gh pr merge"],
  ["omp", "plugin", "install", "x"], ["omp", "-p", "hi"], ["omp", "plugin", "upgrade"],
  ["rm", "-rf", "/"], ["node", "--version"], ["sh", "-c", "gh --version"], ["GH", "--version"], ["/usr/bin/gh", "--version"],
  [], "gh --version", null, ["gh", 1], ["gh", "--version\n"], ["gh", "--help\u0000"],
];

test("a mutation, a token read, an extension stub, an installer, an unknown tool and a malformed command are refused", () => {
  for (const argv of REFUSED) {
    const verdict = commandAllowed(argv);
    assert.equal(verdict.allowed, false, JSON.stringify(argv));
    assert.equal(verdict.line, null, JSON.stringify(argv));
    assert.ok(verdict.why.length > 0, JSON.stringify(argv));
  }
});

test("only a GET to a plain path is a read", () => {
  assert.equal(restAllowed("GET", "versions").allowed, true);
  assert.equal(restAllowed("get", "rate_limit").allowed, true);
  assert.equal(restAllowed("GET", "repos/ctxr-dev/calmer").allowed, true);
  for (const method of ["POST", "PUT", "PATCH", "DELETE", "HEAD", "", undefined, null]) assert.equal(restAllowed(method, "versions").allowed, false, String(method));
  for (const path of ["-x", "", undefined, "https://example.com/x", "../x", "a/../b", "a b", "a\nb", "graphql", "/graphql"]) assert.equal(restAllowed("GET", path).allowed, false, String(path));
});

const PING = "query Ping { __typename }";

test("a request that runs only Ping is a read, even when other documents travel along unrun", () => {
  assert.equal(graphqlAllowed({ query: PING, operationName: "Ping" }).allowed, true);
  assert.equal(graphqlAllowed({ query: `${PING}\nmutation Merge($id: ID!) { mergePullRequest(input: {pullRequestId: $id}) { clientMutationId } }`, operationName: "Ping" }).allowed, true);
  assert.equal(graphqlAllowed({ query: `${PING}\nquery A { viewer { login } }`, operationName: "Ping" }).allowed, true);
});

test("an introspection of the schema is a read", () => {
  assert.equal(graphqlAllowed({ query: 'query{ __type(name:"Mutation"){ fields(includeDeprecated:true){ name isDeprecated } } }' }).allowed, true);
  assert.equal(graphqlAllowed({ query: "query { __schema { mutationType { name } } }" }).allowed, true);
});

test("a mutation, a document that runs something else and a request with no operation named are refused", () => {
  const refused = [
    { query: "mutation M { mergePullRequest(input: {pullRequestId: \"x\"}) { clientMutationId } }" },
    { query: "mutation M { x }", operationName: "M" },
    { query: `${PING}\nmutation Merge { x }`, operationName: "Merge" },
    { query: `${PING}\nquery A { viewer { login } }`, operationName: "A" },
    { query: `${PING}\nquery A { viewer { login } }` },
    { query: "query { viewer { login } }" },
    { query: "query A { __typename }", operationName: "Ping" },
    { query: "mutation { __typename }" },
    { query: 'query { __type(name: "X") { name } viewer { login } }' },
    { query: "{ __type(name: \"X\") { name } } mutation { x }" },
    { query: PING, operationName: "ping" },
    { query: "", operationName: "Ping" }, { operationName: "Ping" }, null, undefined, "query Ping { __typename }",
  ];
  for (const request of refused) assert.equal(graphqlAllowed(request).allowed, false, JSON.stringify(request));
});
