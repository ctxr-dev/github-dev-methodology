import assert from "node:assert/strict";
import { test } from "node:test";
import { CLASSIC, FINE, FORK, UPSTREAM, ownRepo, pathsOf, upstreamWorld, writesOf } from "./lib/upstream-world.mjs";

const BRANCH = "fix/1-x";
const PULL = { title: "fix(init): plain sentence", body: "What was wrong.\n\nWhat I changed.", base: "main", branch: BRANCH, draft: true };
const ISSUE = { title: "status fails on gh 2.110", body: "What happened.", since: "2026-01-01T00:00:00Z" };
const ALICE_FORK = ownRepo(FORK, { fork: true, parent: UPSTREAM });

const forked = (t, options = {}) => upstreamWorld(t, { extraRepos: [ALICE_FORK], ...options });
const callsTo = (fake, pattern) => fake.calls().filter((entry) => pattern.test(entry.path));

test("a pull request is posted with the head owner, the draft flag and maintainer edits, and no label", async (t) => {
  const { upstream, fake } = forked(t);
  const made = await upstream.createPull(PULL).catch((error) => error);
  const [post] = writesOf(fake);
  assert.deepEqual([post.method, post.path], ["POST", `/repos/${UPSTREAM}/pulls`]);
  assert.deepEqual(post.body, { title: PULL.title, body: PULL.body, head: `alice:${BRANCH}`, base: "main", draft: true, maintainer_can_modify: true });
  assert.deepEqual(made, { kind: "pull", number: 1, url: `https://github.com/${UPSTREAM}/pull/1`, state: "open", draft: true, created: true });
});

test("the number is handed over right after the post and before any other call", async (t) => {
  const { upstream, fake } = forked(t);
  const seen = [];
  await upstream.createPull({ ...PULL, onPosted: (found) => seen.push({ found, calls: fake.calls().length }) });
  assert.deepEqual(seen, [{ found: { number: 1, url: `https://github.com/${UPSTREAM}/pull/1` }, calls: 3 }]);
  assert.deepEqual(fake.calls().map((entry) => `${entry.method} ${entry.path}`), ["POST /graphql", `GET /repos/${UPSTREAM}/pulls`, `POST /repos/${UPSTREAM}/pulls`, `GET /repos/${UPSTREAM}/pulls/1`]);
});

test("a rerun finds the pull request by its head, makes no second one and never hands the number over again", async (t) => {
  const { upstream, fake } = forked(t);
  await upstream.createPull(PULL);
  let handed = 0;
  const again = await upstream.createPull({ ...PULL, onPosted: () => (handed += 1) });
  assert.deepEqual([again.number, again.created, handed], [1, false, 0]);
  assert.equal(writesOf(fake).length, 1);
  const listing = callsTo(fake, /\/pulls$/).filter((entry) => entry.method === "GET").at(-1);
  assert.deepEqual([listing.query.head, listing.query.state], [`alice:${BRANCH}`, "all"]);
});

test("a crash between the post and the record leaves exactly one pull request after the rerun", async (t) => {
  const { upstream, fake } = forked(t);
  await assert.rejects(upstream.createPull({ ...PULL, onPosted: () => { throw new Error("disk full"); } }), /disk full/);
  const again = await upstream.createPull(PULL);
  assert.deepEqual([again.number, again.created], [1, false]);
  assert.equal((await fake.world()).contrib.pulls[UPSTREAM].length, 1);
});

test("a pull request that the maintainers closed is reported as closed and never made again", async (t) => {
  const { upstream, fake } = forked(t);
  await upstream.createPull(PULL);
  await fake.update((world) => { world.contrib.pulls[UPSTREAM][0].state = "closed"; });
  const again = await upstream.createPull(PULL);
  assert.deepEqual([again.state, again.created], ["closed", false]);
  assert.equal(writesOf(fake).length, 1);
});

test("a fine-grained token gets a prefilled compare address and makes no pull request call", async (t) => {
  const { upstream, fake } = forked(t, { token: FINE });
  const handoff = await upstream.createPull(PULL);
  const title = encodeURIComponent(PULL.title);
  assert.deepEqual(handoff, { kind: "handoff", url: `https://github.com/${UPSTREAM}/compare/main...alice:fix/1-x?expand=1&title=${title}&body=${encodeURIComponent(PULL.body)}`, bodyInUrl: true });
  assert.deepEqual(callsTo(fake, /\/pulls/), []);
  assert.deepEqual(writesOf(fake), []);
});

test("a text too long for an address keeps only the title in the address", async (t) => {
  const { upstream } = forked(t, { token: FINE });
  const handoff = await upstream.createPull({ ...PULL, body: "word ".repeat(2000) });
  assert.equal(handoff.bodyInUrl, false);
  assert.equal(handoff.url, `https://github.com/${UPSTREAM}/compare/main...alice:fix/1-x?expand=1&title=${encodeURIComponent(PULL.title)}`);
});

test("a 403 that says the resource is not accessible also gives the compare address, and a closed policy does not", async (t) => {
  const hidden = forked(t, { token: CLASSIC, contrib: { tokenKind: "fine" } });
  assert.equal((await hidden.upstream.createPull(PULL)).kind, "handoff");
  assert.equal(callsTo(hidden.fake, /\/pulls$/).filter((entry) => entry.method === "POST").length, 1);
  const closed = forked(t, { policy: { pullRequestCreationPolicy: "COLLABORATORS_ONLY" } });
  await assert.rejects(closed.upstream.createPull(PULL), { code: "request_failed", status: 403 });
});

test("a pull request needs a plain branch, a boolean draft flag and a title, and a head without the owner is impossible", async (t) => {
  const { upstream, fake } = forked(t);
  for (const bad of [{ draft: "yes" }, { draft: undefined }, { branch: "alice:x" }, { branch: "" }, { title: " " }, { base: "" }, { body: 5 }]) await assert.rejects(upstream.createPull({ ...PULL, ...bad }), TypeError, JSON.stringify(bad));
  assert.deepEqual(fake.calls(), []);
});

test("an issue carries a title and a body and nothing else, and is read back by its number", async (t) => {
  const { upstream, fake } = upstreamWorld(t);
  assert.deepEqual(await upstream.createIssue(ISSUE), { kind: "issue", number: 1, url: `https://github.com/${UPSTREAM}/issues/1`, state: "open", created: true });
  const [post] = writesOf(fake);
  assert.deepEqual([post.path, post.body], [`/repos/${UPSTREAM}/issues`, { title: ISSUE.title, body: ISSUE.body }]);
  assert.deepEqual(pathsOf(fake).slice(-2), [`/repos/${UPSTREAM}/issues`, `/repos/${UPSTREAM}/issues/1`]);
});

test("an issue is found again by the list of its creator since a time, never by search", async (t) => {
  const { upstream, fake } = upstreamWorld(t);
  await upstream.createIssue(ISSUE);
  let handed = 0;
  const again = await upstream.createIssue({ ...ISSUE, onPosted: () => (handed += 1) });
  assert.deepEqual([again.number, again.created, handed], [1, false, 0]);
  assert.equal(writesOf(fake).length, 1);
  const listing = callsTo(fake, /\/issues$/).filter((entry) => entry.method === "GET").at(-1);
  assert.deepEqual([listing.query.creator, listing.query.since, listing.query.state], ["alice", ISSUE.since, "all"]);
  assert.deepEqual(callsTo(fake, /\/search\//), []);
});

test("an issue of another text, another author or an older time is not taken for this one", async (t) => {
  const seeded = { number: 1, id: 1, html_url: `https://github.com/${UPSTREAM}/issues/1`, title: ISSUE.title, body: ISSUE.body, state: "open", created_at: "2025-06-01T00:00:00Z", creator: "alice" };
  const old = upstreamWorld(t, { contrib: { issues: { [UPSTREAM]: [seeded] }, numbers: { [UPSTREAM]: 1 } } });
  assert.equal((await old.upstream.createIssue(ISSUE)).created, true);
  const same = upstreamWorld(t, { contrib: { issues: { [UPSTREAM]: [{ ...seeded, created_at: "2026-02-01T00:00:00Z", creator: "bob" }] }, numbers: { [UPSTREAM]: 1 } } });
  assert.equal((await same.upstream.createIssue(ISSUE)).created, true);
  const changed = upstreamWorld(t, { contrib: { issues: { [UPSTREAM]: [{ ...seeded, created_at: "2026-02-01T00:00:00Z", body: "other" }] }, numbers: { [UPSTREAM]: 1 } } });
  assert.equal((await changed.upstream.createIssue(ISSUE)).created, true);
  const lines = upstreamWorld(t, { contrib: { issues: { [UPSTREAM]: [{ ...seeded, created_at: "2026-02-01T00:00:00Z", body: `${ISSUE.body}\r\n` }] }, numbers: { [UPSTREAM]: 1 } } });
  assert.deepEqual(await lines.upstream.createIssue(ISSUE).then((found) => [found.number, found.created]), [1, false]);
});

test("a pull request in the issue list is not an issue, and bad input is a type error with no call", async (t) => {
  const { upstream, fake } = upstreamWorld(t, { contrib: { pulls: { [UPSTREAM]: [{ number: 1, id: 1, html_url: `https://github.com/${UPSTREAM}/pull/1`, title: ISSUE.title, body: ISSUE.body, state: "open", created_at: "2026-02-01T00:00:00Z", creator: "alice", headLabel: "alice:x", headRef: "x", headLogin: "alice", baseRef: "main", baseSlug: UPSTREAM }] }, numbers: { [UPSTREAM]: 1 } } });
  assert.equal((await upstream.createIssue(ISSUE)).created, true);
  const before = fake.calls().length;
  for (const bad of [{ title: "" }, { body: 1 }, { since: "yesterday" }, { since: undefined }]) await assert.rejects(upstream.createIssue({ ...ISSUE, ...bad }), TypeError, JSON.stringify(bad));
  assert.equal(fake.calls().length, before);
});

test("a repository that closed its issues refuses the issue with the host's words", async (t) => {
  const { upstream } = upstreamWorld(t, { policy: { viewerCanCreateIssues: false } });
  await assert.rejects(upstream.createIssue(ISSUE), { code: "request_failed", status: 410 });
});

test("every write goes through the request layer and is paced as a write", async (t) => {
  const { upstream, fake, runs } = forked(t);
  await upstream.createPull(PULL);
  await upstream.createIssue(ISSUE);
  assert.equal(runs.length, fake.calls().length);
  const posts = runs.filter((spec) => spec.write === true);
  assert.equal(posts.length, 2);
});
