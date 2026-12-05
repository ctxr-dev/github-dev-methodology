import assert from "node:assert/strict";
import { test } from "node:test";
import { ABORT_EXIT, DEFAULT_SHAPES, GuardAbort, SANDBOX_REPO, bypassProblems, createGuard, requireFineGrainedToken, tokenKind } from "../helpers/live-guard.mjs";

const REPO = `repos/${SANDBOX_REPO}`;
const verdict = (argv, { env = {}, ids = [], stdin = "", shapes } = {}) => {
  try {
    createGuard({ ids, shapes }).inspect({ argv, env, stdin });
    return "allow";
  } catch (error) {
    assert.ok(error instanceof GuardAbort, error.stack);
    return error.message;
  }
};
const query = (text, ...fields) => ["api", "graphql", "-f", `query=${text}`, ...fields.flatMap((field) => ["-f", field])];
const REPOSITORY = "query SandboxRepository($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { id } }";
const CLOSE_SHAPES = [...DEFAULT_SHAPES, { operation: "CloseIssue", type: "mutation", roots: ["closeIssue"], variables: {}, free: ["issueId"] }];
const CLOSE = "mutation CloseIssue($issueId: ID!) { closeIssue(input: {issueId: $issueId}) { clientMutationId } }";
const ANONYMOUS = "query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { id } }";
const ANONYMOUS_SHAPES = [{ type: "query", roots: ["repository"], variables: { owner: "ctxr-dev", name: "calmer-e2e-sandbox" } }];
const SANDBOX_VARIABLES = ["owner=ctxr-dev", "name=calmer-e2e-sandbox"];

test("a call shape on the allowlist and pinned to the sandbox is allowed", () => {
  for (const argv of [["api", "rate_limit"], ["api", "/user"], ["api", REPO], ["api", `${REPO}/issues`, "-f", "state=all"], ["api", "-X", "POST", `${REPO}/issues`, "-f", "title=A bug", "-f", "body=text #3"], ["api", "-X", "PATCH", `${REPO}/issues/12`, "-f", "state=closed"], ["api", `repos/CTXR-DEV/Calmer-E2E-Sandbox/issues/3`]]) {
    assert.equal(verdict(argv), "allow", argv.join(" "));
  }
  assert.equal(verdict(query(REPOSITORY, "owner=ctxr-dev", "name=calmer-e2e-sandbox")), "allow");
});

test("a call shape that is not on the allowlist aborts, whatever the repository", () => {
  const cases = [
    [["api", "-X", "DELETE", REPO], /DELETE repos\/ctxr-dev\/calmer-e2e-sandbox is not on the allowlist/],
    [["api", `${REPO}/pulls`], /not on the allowlist/],
    [["api", "-X", "PUT", `${REPO}/issues/3`], /PUT .* is not on the allowlist/],
    [["api", `${REPO}/issues/abc`], /not on the allowlist/],
    [["api", "search/issues", "-f", "q=x"], /not on the allowlist/],
    [["api", "user/repos"], /not on the allowlist/],
    [["repo", "delete", SANDBOX_REPO], /the command "repo delete" is not on the allowlist/],
    [[], /the command "" is not on the allowlist/],
    [query("query Other { viewer { login } }"), /the GraphQL operation Other is not on the allowlist/],
    [query("{ viewer { login } }"), /an anonymous query on viewer is not on the allowlist/],
    [query(REPOSITORY.replace("query", "mutation"), "owner=ctxr-dev", "name=calmer-e2e-sandbox"), /is a mutation and its shape allows a query/],
  ];
  for (const [argv, reason] of cases) assert.match(verdict(argv), reason, argv.join(" "));
});

test("an endpoint that names another repository, another organization or a path trick aborts", () => {
  const cases = [
    [["api", "repos/other/repo/issues"], /another repository: other\/repo/],
    [["api", `${REPO}-evil/issues`], /another repository: ctxr-dev\/calmer-e2e-sandbox-evil/],
    [["api", `${REPO}/../other/x`], /cannot be read as a plain path/],
    [["api", `${REPO}%2f..%2fother`], /cannot be read as a plain path/],
    [["api", `${REPO}//issues`], /cannot be read as a plain path/],
    [["api", "orgs/other/repos"], /another organization: other/],
    [["api", "orgs/ctxr-dev/repos"], /orgs\/ctxr-dev\/repos is not on the allowlist/],
    [["api", "https://api.github.com/repos/other/repo"], /cannot be read as a plain path|not on the allowlist|another/],
  ];
  for (const [argv, reason] of cases) assert.match(verdict(argv), reason, argv.join(" "));
});

test("GH_REPO, GH_HOST, --hostname, --repo and -R must name the sandbox", () => {
  assert.equal(verdict(["api", REPO], { env: { GH_REPO: SANDBOX_REPO, GH_HOST: "github.com" } }), "allow");
  assert.match(verdict(["api", REPO], { env: { GH_REPO: "other/repo" } }), /GH_REPO names another repository: other\/repo/);
  assert.match(verdict(["api", REPO], { env: { GH_HOST: "ghe.example.invalid" } }), /GH_HOST names another host/);
  assert.match(verdict(["api", "--hostname", "ghe.example.invalid", REPO]), /--hostname names another host/);
  assert.match(verdict(["api", "--hostname=ghe.example.invalid", REPO]), /--hostname names another host/);
  for (const flag of [["--repo", "other/repo"], ["--repo=other/repo"], ["-R", "other/repo"], ["-Rother/repo"], ["-R=other/repo"], ["-R"]]) {
    assert.match(verdict(["api", REPO, ...flag]), /names another repository or none/, flag.join(" "));
  }
  assert.match(verdict(["api", REPO, "-R", SANDBOX_REPO]), /the call cannot be parsed: unknown flag: -R/);
});

test("a body, title or comment that points at another repository aborts, in every form", () => {
  const cases = [
    "see other/repo#12", "Closes other/repo#3", "fixes: OTHER/Repo#9", "Resolves https://github.com/other/repo/issues/3",
    "look at https://github.com/other/repo", "https://api.github.com/repos/other/repo/issues/1", "Fixed https://github.com/other/repo/pull/4",
  ];
  for (const text of cases) assert.match(verdict(["api", "-X", "POST", `${REPO}/issues`, "-f", `body=${text}`]), /another repository: /i, text);
  assert.equal(verdict(["api", "-X", "POST", `${REPO}/issues`, "-f", "title=ok", "-F", "draft=true"]), "allow");
  assert.match(verdict(["api", "-X", "POST", `${REPO}/issues`, "--input", "-"], { stdin: '{"title":"t","body":"x other/repo#1"}' }), /a reference to another repository: other\/repo/);
  assert.match(verdict(["api", `${REPO}/issues`, "-f", "state=other/repo#1"]), /another repository/);
  for (const text of ["see #12", `see ${SANDBOX_REPO}#12`, `Closes ${SANDBOX_REPO}#3`, `https://github.com/${SANDBOX_REPO}/issues/1`, "a/b without a number"]) {
    assert.equal(verdict(["api", "-X", "POST", `${REPO}/issues`, "-f", `body=${text}`]), "allow", text);
  }
});

test("a node id that no sandbox call returned aborts, in a variable, a nested input or a literal, and a returned id is accepted", () => {
  const call = query(CLOSE, "issueId=I_kwSEEDissue01");
  assert.match(verdict(call, { shapes: CLOSE_SHAPES }), /the node id I_kwSEEDissue01 was not returned by a sandbox call/);
  assert.equal(verdict(call, { shapes: CLOSE_SHAPES, ids: ["I_kwSEEDissue01"] }), "allow");
  const literal = query('mutation CloseIssue { closeIssue(input: {issueId: "I_kwSEEDliteral99"}) { clientMutationId } }');
  assert.match(verdict(literal, { shapes: CLOSE_SHAPES }), /I_kwSEEDliteral99/);
  const nested = ["api", "-X", "POST", `${REPO}/issues`, "--input", "-"];
  assert.match(verdict(nested, { stdin: '{"title":"t","assignee":{"node_id":"MDQ6SEEDforeign1"}}' }), /MDQ6SEEDforeign1/);
  const guard = createGuard({ shapes: CLOSE_SHAPES });
  guard.record({ data: { repository: { issues: { nodes: [{ id: "I_kwSEEDissue02", number: 2 }] } } } });
  guard.record({ id: 5, node_id: "MDU6SEEDrest0001" });
  assert.doesNotThrow(() => guard.inspect({ argv: query(CLOSE, "issueId=I_kwSEEDissue02"), env: {} }));
  assert.doesNotThrow(() => guard.inspect({ argv: ["api", "-X", "POST", `${REPO}/issues`, "--input", "-"], env: {}, stdin: '{"node_id":"MDU6SEEDrest0001"}' }));
  assert.equal(guard.known.has("5"), false);
});

test("GraphQL variables are pinned to the sandbox and unlisted or missing variables abort", () => {
  assert.match(verdict(query(REPOSITORY, "owner=other", "name=calmer-e2e-sandbox")), /the variable owner of SandboxRepository is not pinned to the sandbox/);
  assert.match(verdict(query(REPOSITORY, "owner=ctxr-dev", "name=other")), /the variable name .* not pinned/);
  assert.match(verdict(query(REPOSITORY, "owner=ctxr-dev", "name=calmer-e2e-sandbox", "extra=1")), /the variable extra of SandboxRepository is not on its shape/);
  assert.match(verdict(query(REPOSITORY, "owner=ctxr-dev")), /the variable name of SandboxRepository is missing/);
});

test("an anonymous GraphQL call matches a shape by its root fields and by nothing else", () => {
  assert.equal(verdict(query(ANONYMOUS, ...SANDBOX_VARIABLES), { shapes: ANONYMOUS_SHAPES }), "allow");
  assert.match(verdict(query(ANONYMOUS, ...SANDBOX_VARIABLES)), /an anonymous query on repository is not on the allowlist/);
  assert.match(verdict(query("{ viewer { login } }"), { shapes: ANONYMOUS_SHAPES }), /an anonymous query on viewer is not on the allowlist/);
  const widened = ANONYMOUS.replace("{ id } }", "{ id } viewer { login } }");
  assert.match(verdict(query(widened, ...SANDBOX_VARIABLES), { shapes: ANONYMOUS_SHAPES }), /an anonymous query on repository, viewer is not on the allowlist/);
  assert.match(verdict(query(ANONYMOUS.replace("query(", "mutation("), ...SANDBOX_VARIABLES), { shapes: ANONYMOUS_SHAPES }), /an anonymous mutation on repository is not on the allowlist/);
  assert.match(verdict(query(ANONYMOUS, "owner=other", "name=calmer-e2e-sandbox"), { shapes: ANONYMOUS_SHAPES }), /the variable owner of an anonymous query on repository is not pinned to the sandbox/);
  assert.match(verdict(query(ANONYMOUS, ...SANDBOX_VARIABLES, "extra=1"), { shapes: ANONYMOUS_SHAPES }), /the variable extra of an anonymous query on repository is not on its shape/);
});

test("a named GraphQL call matches by its name and its root fields must be allowed as well", () => {
  const lying = REPOSITORY.replace("repository(owner: $owner, name: $name) { id }", "viewer { login }");
  assert.equal(verdict(query(REPOSITORY, ...SANDBOX_VARIABLES)), "allow");
  assert.match(verdict(query(lying, ...SANDBOX_VARIABLES)), /the root fields of SandboxRepository are viewer, and its shape allows repository/);
  assert.match(verdict(query(ANONYMOUS.replace("query(", "query Named("), ...SANDBOX_VARIABLES), { shapes: ANONYMOUS_SHAPES }), /the GraphQL operation Named is not on the allowlist/);
  const unlisted = [{ operation: "SandboxRepository", type: "query", variables: {} }];
  assert.match(verdict(query(REPOSITORY, ...SANDBOX_VARIABLES), { shapes: unlisted }), /its shape allows no root field/);
});

test("a percent-encoded name is accepted only in the name segment of a listed shape", () => {
  const shapes = [...DEFAULT_SHAPES, { method: "PATCH", path: "repos/{repo}/labels/{name}" }];
  const patch = (name) => ["api", "-X", "PATCH", `${REPO}/labels/${name}`, "-f", "color=CFD3D7"];
  assert.equal(verdict(patch("priority%3Ae2e-abc"), { shapes }), "allow");
  assert.equal(verdict(patch("archived%3Apriority%3AE2E-ABC"), { shapes }), "allow");
  for (const name of ["a%2Fb", "a%2fb", "%2e%2e", "a%5Cb", "a%00b", "a%zz", "a%3", "a b"]) assert.match(verdict(patch(name), { shapes }), /cannot be read as a plain path/, name);
  assert.match(verdict(patch("priority%3Ae2e-abc")), /not on the allowlist/);
  assert.match(verdict(["api", "-X", "PATCH", `${REPO}/issues/1%3A2`], { shapes }), /not on the allowlist/);
});

test("a call that cannot be parsed aborts", () => {
  const cases = [
    ["api", "--jq", ".x", REPO], ["api", "-f", "novalue", REPO], ["api", "--input", "/nonexistent/body.json", "-X", "POST", `${REPO}/issues`],
    ["api", "--paginate", "--slurp", REPO],
  ];
  for (const argv of cases) assert.match(verdict(argv), /^the call cannot be parsed: /, argv.join(" "));
  assert.match(verdict(["api", "-X", "POST", `${REPO}/issues`, "--input", "-"], { stdin: "{broken" }), /the request body is not JSON, so it cannot be scanned/);
  assert.equal(verdict(["api", "-X", "POST", `${REPO}/issues`, "--input", "-"], { stdin: '{"title":"fine"}' }), "allow");
});

test("the token of a live run must be fine-grained and a classic token is refused", () => {
  const fine = ["github", "pat", "SEED-agent-token"].join("_");
  const classic = `${"gh"}p_SEED-classic-token`;
  assert.deepEqual([tokenKind(fine), tokenKind(classic), tokenKind("gho_SEED-oauth"), tokenKind("SEED-other"), tokenKind("")], ["fine-grained", "classic", "classic", "unknown", "unknown"]);
  assert.equal(requireFineGrainedToken(fine), fine);
  assert.throws(() => requireFineGrainedToken(classic), /found a classic token/);
  assert.throws(() => requireFineGrainedToken(undefined), /found a unknown token/);
});

test("a live test that calls an absolute gh, curl or git push is found, so the shim cannot be skipped", () => {
  const sources = [
    { file: "a.mjs", text: 'spawnSync("/usr/bin/gh", ["api", "x"]);\n' },
    { file: "b.mjs", text: 'run(`curl -s https://api.github.com/user`);\n' },
    { file: "c.mjs", text: 'git(["push", "origin", "main"]);\n' },
    { file: "d.mjs", text: 'spawnSync("gh", ["api", "rate_limit"]);\nconst path = "/tmp/work";\n' },
  ];
  assert.deepEqual(bypassProblems(sources), ["a.mjs:1: a live test calls an absolute gh, curl or git push", "b.mjs:1: a live test calls an absolute gh, curl or git push", "c.mjs:1: a live test calls an absolute gh, curl or git push"]);
  assert.equal(ABORT_EXIT, 98);
});
