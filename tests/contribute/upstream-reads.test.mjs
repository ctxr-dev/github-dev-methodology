import assert from "node:assert/strict";
import { test } from "node:test";
import { checkUpstream } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { CLASSIC, FINE, FORK, UPSTREAM, ownRepo, pathsOf, upstreamWorld, writesOf } from "./lib/upstream-world.mjs";

const issue = (number, title, extra = {}) => ({ number, id: number, html_url: `https://github.com/${UPSTREAM}/issues/${number}`, title, body: "", state: "open", created_at: "2026-01-01T00:00:00Z", creator: "bob", ...extra });
const pull = (number, title, extra = {}) => ({ ...issue(number, title), html_url: `https://github.com/${UPSTREAM}/pull/${number}`, headLabel: "bob:x", headRef: "x", headLogin: "bob", baseRef: "main", baseSlug: UPSTREAM, ...extra });

test("the adapter is an upstream port of the seven methods and names its target", (t) => {
  const { upstream } = upstreamWorld(t);
  assert.deepEqual(checkUpstream(upstream), []);
  assert.equal(upstream.target, "github.com/ctxr-dev/calmer");
  assert.equal(Object.isFrozen(upstream), true);
});

test("the viewer answers the login, the noreply address, the token class, the permission and the fork state, and writes nothing", async (t) => {
  const { upstream, fake } = upstreamWorld(t);
  assert.deepEqual(await upstream.viewer(), {
    login: "alice", noreply: "7+alice@users.noreply.github.com", tokenKind: "classic", permission: "read", fork: { state: "missing", repo: FORK, reason: null },
  });
  assert.deepEqual(writesOf(fake), []);
});

test("the token class comes from the prefix only and the token itself never leaves", async (t) => {
  for (const [token, kind] of [[FINE, "fine-grained"], [CLASSIC, "classic"], ["SEED-other", "unknown"]]) {
    const result = await upstreamWorld(t, { token }).upstream.viewer();
    assert.equal(result.tokenKind, kind, token);
    assert.equal(JSON.stringify(result).includes("SEED"), false, token);
  }
  assert.equal((await upstreamWorld(t, { tokenFails: true }).upstream.viewer()).tokenKind, "unknown");
});

test("the fork state is missing, ready, or refused with the reason", async (t) => {
  const notFork = upstreamWorld(t, { extraRepos: [ownRepo(FORK)] });
  assert.deepEqual((await notFork.upstream.viewer()).fork, { state: "refused", repo: FORK, reason: "name_taken" });
  const other = upstreamWorld(t, { extraRepos: [ownRepo("bob/other"), ownRepo(FORK, { fork: true, parent: "bob/other" })] });
  assert.deepEqual((await other.upstream.viewer()).fork, { state: "refused", repo: FORK, reason: "parent" });
  const made = upstreamWorld(t);
  await made.upstream.fork();
  assert.deepEqual((await made.upstream.viewer()).fork, { state: "ready", repo: FORK, reason: null });
});

test("the policy of an open repository gives an outsider both writes, the base tip, the release and the report page", async (t) => {
  const { upstream, fake } = upstreamWorld(t);
  assert.deepEqual(await upstream.repoPolicy(), {
    repo: UPSTREAM, permission: "read", archived: false, pullRequests: "open", issues: "open", defaultBranch: "main",
    baseTip: "0123456789abcdef0123456789abcdef01234567", latestRelease: "v2.0.0", reportUrl: `https://github.com/${UPSTREAM}/security/advisories/new`,
  });
  assert.deepEqual(writesOf(fake), []);
});

test("every way to close pull requests or issues is read as closed, and write access keeps pull requests open", async (t) => {
  const read = async (options) => {
    const { pullRequests, issues } = await upstreamWorld(t, options).upstream.repoPolicy();
    return [pullRequests, issues];
  };
  assert.deepEqual(await read({ policy: { pullRequestCreationPolicy: "COLLABORATORS_ONLY" } }), ["closed", "open"]);
  assert.deepEqual(await read({ policy: { hasPullRequestsEnabled: false } }), ["closed", "open"]);
  assert.deepEqual(await read({ policy: { forkingAllowed: false } }), ["closed", "open"]);
  assert.deepEqual(await read({ policy: { viewerCanCreateIssues: false } }), ["open", "closed"]);
  assert.deepEqual(await read({ policy: { pullRequestCreationPolicy: "COLLABORATORS_ONLY", viewerCanCreateIssues: false } }), ["closed", "closed"]);
  assert.deepEqual(await read({ policy: { pullRequestCreationPolicy: "SOMETHING_NEW" } }), ["closed", "open"]);
});

test("an archived repository and a user with write access are read as such", async (t) => {
  const archived = upstreamWorld(t);
  await archived.fake.update((world) => { world.repos[UPSTREAM].archived = true; });
  const closed = await archived.upstream.repoPolicy();
  assert.deepEqual([closed.archived, closed.pullRequests, closed.issues], [true, "closed", "closed"]);
  const writer = upstreamWorld(t, { policy: { pullRequestCreationPolicy: "COLLABORATORS_ONLY" } });
  await writer.fake.update((world) => { world.repos[UPSTREAM].permissions = { admin: false, maintain: false, push: true, triage: true, pull: true }; });
  const open = await writer.upstream.repoPolicy();
  assert.deepEqual([open.permission, open.pullRequests], ["write", "open"]);
});

test("a repository with no release answers null for the release", async (t) => {
  const { upstream } = upstreamWorld(t, { policy: { latestRelease: null } });
  assert.equal((await upstream.repoPolicy()).latestRelease, null);
});

test("a search answers plain hits, quotes every term and reads the issue and the pull request apart", async (t) => {
  const { upstream, fake } = upstreamWorld(t, { contrib: { issues: { [UPSTREAM]: [issue(1, "status fails on gh 2.110")] }, pulls: { [UPSTREAM]: [pull(2, "fix status on gh 2.110", { state: "closed" })] } } });
  assert.deepEqual(await upstream.search({ kind: "issue", terms: ["status fails"] }), [{ kind: "issue", number: 1, title: "status fails on gh 2.110", url: `https://github.com/${UPSTREAM}/issues/1`, state: "open" }]);
  assert.deepEqual((await upstream.search({ kind: "pull", terms: ["gh 2.110"] })).map((hit) => [hit.kind, hit.number, hit.state]), [["pull", 2, "closed"]]);
  assert.deepEqual(await upstream.search({ kind: "issue", terms: ["nothing like this"] }), []);
  const queries = fake.calls().filter((entry) => entry.path === "/search/issues").map((entry) => entry.query.q);
  assert.deepEqual(queries, [`repo:${UPSTREAM} is:issue "status fails"`, `repo:${UPSTREAM} is:pr "gh 2.110"`, `repo:${UPSTREAM} is:issue "nothing like this"`]);
});

test("a term cannot carry a qualifier or a quote out of its phrase, and a long term is cut", async (t) => {
  const { upstream, fake } = upstreamWorld(t);
  await upstream.search({ kind: "issue", terms: ['say "hi" repo:evil/x', "x".repeat(200), "  ", "end"] });
  const [{ query }] = fake.calls().filter((entry) => entry.path === "/search/issues");
  assert.equal(query.q, `repo:${UPSTREAM} is:issue "say hi repo evil/x" "${"x".repeat(80)}" "end"`);
  assert.ok(query.q.length <= 256);
  await assert.rejects(upstream.search({ kind: "issue", terms: [" ", '""'] }), TypeError);
  await assert.rejects(upstream.search({ kind: "commit", terms: ["x"] }), TypeError);
  assert.equal(fake.calls().filter((entry) => entry.path === "/search/issues").length, 1);
});

test("a failed search rejects and an incomplete answer is refused as not clean", async (t) => {
  const failing = upstreamWorld(t);
  await failing.fake.inject({ kind: "status", status: 500, when: { path: "/search/issues" }, times: 1 });
  await assert.rejects(failing.upstream.search({ kind: "issue", terms: ["x"] }), { code: "request_failed", status: 500 });
  const partial = upstreamWorld(t);
  await partial.fake.inject({ kind: "status", status: 200, body: { total_count: 0, incomplete_results: true, items: [] }, when: { path: "/search/issues" }, times: 1 });
  await assert.rejects(partial.upstream.search({ kind: "issue", terms: ["x"] }), { code: "upstream_refused", reason: "search_incomplete" });
});

test("every read goes through the request layer and a search is paced as a search", async (t) => {
  const { upstream, fake, runs } = upstreamWorld(t);
  await upstream.viewer();
  await upstream.repoPolicy();
  await upstream.search({ kind: "issue", terms: ["x"] });
  assert.equal(runs.length, fake.calls().length);
  assert.deepEqual(runs.map((spec) => [spec.resource, spec.write]), [["graphql", false], ["core", false], ["graphql", false], ["search", false]]);
  assert.deepEqual(pathsOf(fake), ["/graphql", "/repos/alice/calmer", "/graphql", "/search/issues"]);
});
