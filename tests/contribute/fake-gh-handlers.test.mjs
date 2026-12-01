import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runFakeGh } from "../helpers/fake-gh/cli.mjs";
import { createFakeGh } from "../helpers/fake-gh/install.mjs";
import { viewerPermission } from "../helpers/fake-gh/handlers/repo-policy.mjs";
import { seedWorld } from "../helpers/fake-gh/seed.mjs";

const HANDLERS = new URL("../helpers/fake-gh/handlers/", import.meta.url).pathname;
const DOCUMENTS = new URL("../../plugins/calmer/skills/calmer/assets/documents/contribute-fix-back/", import.meta.url);
const UPSTREAM = "ctxr-dev/calmer";
const FORK = "alice/calmer";
const OUTSIDER = Object.freeze({ admin: false, maintain: false, push: false, triage: false, pull: true });

const document = (name) => readFileSync(new URL(name, DOCUMENTS), "utf8");

function setUp(t, { contrib = {}, policy = {}, extraRepos = [] } = {}) {
  const world = seedWorld({
    viewer: { login: "alice", id: 7, name: "Alice" },
    repos: [{ slug: UPSTREAM, record: { private: false, permissions: OUTSIDER, policy } }, ...extraRepos],
    contrib,
  });
  const fake = createFakeGh(t, { world });
  const call = (argv, stdin = "") => runFakeGh({ argv, env: fake.env, cwd: "/", stdin, readFile: (path) => readFileSync(path, "utf8"), handlersDir: HANDLERS });
  const send = async (method, path, body) => {
    const out = await call(["api", "-X", method, path, ...(body === undefined ? [] : ["--input", "-"])], body === undefined ? "" : JSON.stringify(body));
    return { ...out, json: out.stdout.trim().startsWith("{") || out.stdout.trim().startsWith("[") ? JSON.parse(out.stdout) : null };
  };
  const graphql = async (name) => (await call(["api", "graphql", "-f", `query=${document(name)}`, "-f", "owner=ctxr-dev", "-f", "name=calmer"])).stdout;
  return { fake, call, send, graphql };
}

const forkOnce = (send) => send("POST", `repos/${UPSTREAM}/forks`, {});

test("the viewer permission follows the highest level that the repository record grants", () => {
  assert.deepEqual([{ admin: true }, { maintain: true }, { push: true }, { triage: true }, { pull: true }, {}].map(viewerPermission), ["ADMIN", "MAINTAIN", "WRITE", "TRIAGE", "READ", "READ"]);
});

test("the policy document answers the four policy fields of an open repository for an outsider", async (t) => {
  const { graphql } = setUp(t);
  const { data } = JSON.parse(await graphql("ct-repo-policy.graphql"));
  assert.deepEqual(data.repository, {
    nameWithOwner: UPSTREAM, isArchived: false, forkingAllowed: true, viewerPermission: "READ", pullRequestCreationPolicy: "ALL", hasPullRequestsEnabled: true,
    hasIssuesEnabled: true, viewerCanCreateIssues: true, defaultBranchRef: { name: "main", target: { oid: "0123456789abcdef0123456789abcdef01234567" } }, latestRelease: { tagName: "v2.0.0" },
  });
});

test("a repository can close pull requests and issues to outsiders and have no release", async (t) => {
  const { graphql } = setUp(t, { policy: { pullRequestCreationPolicy: "COLLABORATORS_ONLY", hasPullRequestsEnabled: false, viewerCanCreateIssues: false, forkingAllowed: false, latestRelease: null } });
  const { data } = JSON.parse(await graphql("ct-repo-policy.graphql"));
  assert.deepEqual([data.repository.pullRequestCreationPolicy, data.repository.hasPullRequestsEnabled, data.repository.viewerCanCreateIssues, data.repository.forkingAllowed, data.repository.latestRelease], ["COLLABORATORS_ONLY", false, false, false, null]);
});

test("the viewer document answers the login, the database id and the permission, and a plain viewer query still reaches the viewer handler", async (t) => {
  const { graphql, call } = setUp(t);
  const { data } = JSON.parse(await graphql("ct-viewer.graphql"));
  assert.deepEqual(data, { viewer: { login: "alice", databaseId: 7 }, repository: { viewerPermission: "READ" } });
  const plain = JSON.parse((await call(["api", "graphql", "-f", "query=query { viewer { login } }"])).stdout);
  assert.deepEqual(plain.data, { viewer: { login: "alice" } });
});

test("a missing repository is a partial graphql error", async (t) => {
  const { call } = setUp(t);
  const out = await call(["api", "graphql", "-f", `query=${document("ct-repo-policy.graphql")}`, "-f", "owner=ctxr-dev", "-f", "name=nope"]);
  assert.equal(out.exit, 1);
  assert.equal(JSON.parse(out.stdout).data.repository, null);
});

test("a fork is made under the viewer, shows its parent, and a rerun of the call is refused as a taken name", async (t) => {
  const { send } = setUp(t);
  const made = await forkOnce(send);
  assert.equal(made.exit, 0);
  assert.deepEqual([made.json.full_name, made.json.fork, made.json.parent.full_name, made.json.owner.login], [FORK, true, UPSTREAM, "alice"]);
  const again = await forkOnce(send);
  assert.equal(again.exit, 1);
  assert.match(again.stderr, /HTTP 422/);
});

test("a fork answers 404 until it is ready and then shows its parent", async (t) => {
  const { send } = setUp(t, { contrib: { forkReadyAfterReads: 2 } });
  await forkOnce(send);
  const reads = [];
  for (let index = 0; index < 3; index += 1) reads.push(await send("GET", `repos/${FORK}`));
  assert.deepEqual(reads.map((read) => read.exit), [1, 1, 0]);
  assert.match(reads[0].stderr, /HTTP 404/);
  assert.equal(reads[2].json.parent.full_name, UPSTREAM);
});

test("the upstream itself is still read by the repository handler and a disabled fork is refused", async (t) => {
  const { send } = setUp(t, { contrib: { forkingDisabled: true } });
  const upstream = await send("GET", `repos/${UPSTREAM}`);
  assert.deepEqual([upstream.json.full_name, upstream.json.fork, upstream.json.parent], [UPSTREAM, false, undefined]);
  const refused = await forkOnce(send);
  assert.equal(refused.exit, 1);
  assert.match(refused.stderr, /HTTP 403/);
});

test("a cross-fork pull request needs a head with the owner and the fork of the upstream", async (t) => {
  const { send } = setUp(t);
  await forkOnce(send);
  const body = { title: "fix(init): plain sentence", body: "text", head: "alice:fix-init", base: "main", maintainer_can_modify: true, draft: true };
  const made = await send("POST", `repos/${UPSTREAM}/pulls`, body);
  assert.equal(made.exit, 0);
  assert.deepEqual([made.json.number, made.json.head.label, made.json.head.ref, made.json.base.ref, made.json.maintainer_can_modify, made.json.draft, made.json.user.login], [1, "alice:fix-init", "fix-init", "main", true, true, "alice"]);
  const bare = await send("POST", `repos/${UPSTREAM}/pulls`, { ...body, head: "fix-init" });
  assert.equal(bare.exit, 1);
  assert.match(bare.stderr, /HTTP 422/);
});

test("a head repository that is not a fork of the upstream is refused", async (t) => {
  const { send } = setUp(t, { extraRepos: [{ slug: FORK, record: { fork: false, private: false, owner: { login: "alice", id: 7, type: "User" }, permissions: { admin: true, maintain: true, push: true, triage: true, pull: true } } }] });
  const refused = await send("POST", `repos/${UPSTREAM}/pulls`, { title: "t", head: "alice:x", base: "main" });
  assert.equal(refused.exit, 1);
  assert.match(refused.stderr, /HTTP 422/);
});

test("pull requests are found by head and by state, and one of them by number", async (t) => {
  const { send } = setUp(t);
  await forkOnce(send);
  await send("POST", `repos/${UPSTREAM}/pulls`, { title: "first", head: "alice:one", base: "main" });
  await send("POST", `repos/${UPSTREAM}/pulls`, { title: "second", head: "alice:two", base: "main" });
  const byHead = await send("GET", `repos/${UPSTREAM}/pulls?head=alice:two&state=all`);
  assert.deepEqual(byHead.json.map((pull) => [pull.number, pull.title]), [[2, "second"]]);
  assert.deepEqual((await send("GET", `repos/${UPSTREAM}/pulls?head=bob:two`)).json, []);
  assert.equal((await send("GET", `repos/${UPSTREAM}/pulls/1`)).json.title, "first");
  assert.equal((await send("GET", `repos/${UPSTREAM}/pulls/9`)).exit, 1);
});

test("a fine-grained token cannot open the pull request, and a closed repository refuses an outsider", async (t) => {
  const fine = setUp(t, { contrib: { tokenKind: "fine" } });
  await forkOnce(fine.send);
  const hidden = await fine.send("POST", `repos/${UPSTREAM}/pulls`, { title: "t", head: "alice:x", base: "main" });
  assert.equal(hidden.exit, 1);
  assert.match(hidden.stderr, /Resource not accessible by personal access token \(HTTP 403\)/);
  const closed = setUp(t, { policy: { pullRequestCreationPolicy: "COLLABORATORS_ONLY" } });
  await forkOnce(closed.send);
  const limited = await closed.send("POST", `repos/${UPSTREAM}/pulls`, { title: "t", head: "alice:x", base: "main" });
  assert.equal(limited.exit, 1);
  assert.match(limited.stderr, /limited to collaborators\. \(HTTP 403\)/);
});

test("an issue keeps only the title and the body, numbers share the pull request counter, and it is read back", async (t) => {
  const { send } = setUp(t);
  const made = await send("POST", `repos/${UPSTREAM}/issues`, { title: "it broke", body: "text", labels: ["bug"], assignees: ["bob"], type: "Bug" });
  assert.equal(made.exit, 0);
  assert.deepEqual([made.json.number, made.json.title, made.json.body, made.json.labels, made.json.assignees, made.json.type], [1, "it broke", "text", [], [], undefined]);
  assert.equal((await send("GET", `repos/${UPSTREAM}/issues/1`)).json.html_url, `https://github.com/${UPSTREAM}/issues/1`);
});

test("issues are listed by creator and since, and a repository without issues answers 410", async (t) => {
  const { send } = setUp(t);
  await send("POST", `repos/${UPSTREAM}/issues`, { title: "one", body: "" });
  const mine = await send("GET", `repos/${UPSTREAM}/issues?creator=alice&since=2000-01-01T00:00:00Z&state=all`);
  assert.deepEqual(mine.json.map((issue) => issue.title), ["one"]);
  assert.deepEqual((await send("GET", `repos/${UPSTREAM}/issues?creator=bob`)).json, []);
  assert.match((await send("GET", `repos/${UPSTREAM}/issues`)).stderr, /HTTP 404/);
  const off = setUp(t, { policy: { viewerCanCreateIssues: false } });
  const refused = await off.send("POST", `repos/${UPSTREAM}/issues`, { title: "x" });
  assert.equal(refused.exit, 1);
  assert.match(refused.stderr, /HTTP 410/);
});

test("search finds issues and pull requests by kind, state and words, and a failed search is a failure", async (t) => {
  const { send, fake } = setUp(t);
  await forkOnce(send);
  await send("POST", `repos/${UPSTREAM}/issues`, { title: "Widget crashes", body: "" });
  await send("POST", `repos/${UPSTREAM}/pulls`, { title: "fix widget", head: "alice:w", base: "main" });
  const issues = await send("GET", "search/issues?q=repo:ctxr-dev/calmer+is:issue+widget");
  const pulls = await send("GET", "search/issues?q=repo:ctxr-dev/calmer+is:pr+widget+state:open");
  assert.deepEqual([issues.json.total_count, issues.json.items[0].title, pulls.json.total_count, pulls.json.items[0].title], [1, "Widget crashes", 1, "fix widget"]);
  fake.inject({ kind: "status", status: 500, when: { pathPattern: "^/search/issues" } });
  const failed = await send("GET", "search/issues?q=repo:ctxr-dev/calmer+widget");
  assert.equal(failed.exit, 1);
  assert.match(failed.stderr, /HTTP 500/);
});
