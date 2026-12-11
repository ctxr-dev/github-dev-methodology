import assert from "node:assert/strict";
import { test } from "node:test";
import { RequestFailed } from "../../plugins/calmer/skills/calmer/scripts/core/request/errors.mjs";
import { SCOPE_READ_MS, WAIT_DAYS, createScopeFacts, recordedPush, updateOf } from "../../plugins/calmer/skills/calmer/scripts/providers/github/guard/scope-facts.mjs";

const IDENTITY = { host: "github.com", owner: "acme", repo: "widgets" };
const NOW = Date.parse("2026-12-01T12:00:00Z");
const DAY = 86_400_000;
const ago = (ms) => new Date(NOW - ms).toISOString();
const HEAD = "abc1234def5678";
const suite = (age, nextSha = HEAD) => ({ createdAt: ago(age), push: { nextSha } });

const checks = [
  { __typename: "CheckRun", name: "build", conclusion: "SUCCESS", isRequired: true },
  { __typename: "StatusContext", context: "ci", state: "SUCCESS", isRequired: true },
  { __typename: "CheckRun", name: "lint", conclusion: "SUCCESS", isRequired: false },
  { __typename: "CheckRun", name: "slow", conclusion: "FAILURE", isRequired: true },
  { __typename: "StatusContext", context: "legacy", state: "PENDING", isRequired: true },
];

const pull = (change = {}) => ({
  viewer: { login: "octo" },
  repository: {
    defaultBranchRef: { name: "main" },
    issueOrPullRequest: {
      __typename: "PullRequest",
      headRefName: "dependabot/npm/x",
      headRefOid: HEAD,
      title: "Bump x from 1.2.3 to 1.3.0",
      headRepository: { nameWithOwner: "acme/widgets" },
      baseRepository: { nameWithOwner: "acme/widgets" },
      author: { __typename: "Bot", login: "dependabot" },
      commits: { nodes: [{ commit: { message: "Bump x\n\nupdate-type: version-update:semver-minor", committedDate: ago(400 * DAY), pushedDate: ago(400 * DAY), checkSuites: { nodes: [suite(WAIT_DAYS * DAY)] }, statusCheckRollup: { contexts: { nodes: checks } } } }] },
      timelineItems: { nodes: [] },
      reviews: { nodes: [{ author: { login: "octo" }, state: "APPROVED" }, { author: null, state: "COMMENTED" }] },
      ...change,
    },
  },
});

function factsOf(answer, options = {}) {
  const calls = [];
  const transport = { graphql: async (query, variables) => (calls.push({ query, variables }), answer instanceof Error ? Promise.reject(answer) : typeof answer === "function" ? answer() : { body: { data: answer } }) };
  return { calls, scopeFacts: createScopeFacts({ transport, identity: IDENTITY, now: () => NOW, ...options }) };
}

const withCommit = (change) => {
  const base = pull().repository.issueOrPullRequest.commits.nodes[0].commit;
  return pull({ commits: { nodes: [{ commit: { ...base, ...change } }] } });
};

const waitMetOf = async (answer) => (await factsOf(answer).scopeFacts({ number: 7 })).waitMet;
const bare = (nodes) => pull({ timelineItems: { nodes }, commits: { nodes: [{ commit: { message: "x", statusCheckRollup: null } }] } });

test("a pull request reads as the facts the merge scope needs, in one call", async () => {
  const { calls, scopeFacts } = factsOf(pull());
  const facts = await scopeFacts({ repo: null, number: 7 });
  assert.deepEqual(facts, {
    kind: "pull-request", headBranch: "dependabot/npm/x", defaultBranch: "main", headRepo: "acme/widgets", baseRepo: "acme/widgets",
    author: "dependabot[bot]", viewer: "octo", update: "minor", waitMet: true, checksSucceeded: 2, headSha: "abc1234def5678",
    reviews: [{ login: "octo", state: "approved" }, { login: null, state: "commented" }],
  });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].variables, { owner: "acme", name: "widgets", number: 7 });
  assert.match(calls[0].query, /isRequired\(pullRequestNumber: \$number\)/);
  assert.doesNotMatch(calls[0].query, /mutation/i);
  assert.match(calls[0].query, /checkSuites\(last: 100\)\{nodes\{createdAt push\{nextSha\}\}\}/);
  assert.match(calls[0].query, /HeadRefForcePushedEvent\{createdAt afterCommit\{oid\}\}/);
  assert.doesNotMatch(calls[0].query, /committedDate|pushedDate|authoredDate/);
});

test("the wait is 14 days from the last push GitHub recorded for this head: the boundary counts, a day less does not, a later force push of it resets it", async () => {
  assert.equal(WAIT_DAYS, 14);
  assert.equal(await waitMetOf(withCommit({ checkSuites: { nodes: [suite(WAIT_DAYS * DAY)] } })), true);
  assert.equal(await waitMetOf(withCommit({ checkSuites: { nodes: [suite(WAIT_DAYS * DAY - 1)] } })), false);
  assert.equal(await waitMetOf(bare([{ createdAt: ago(WAIT_DAYS * DAY), afterCommit: { oid: HEAD } }])), true);
  assert.equal(await waitMetOf(bare([{ createdAt: ago(WAIT_DAYS * DAY - 1), afterCommit: { oid: HEAD } }])), false);
  assert.equal(await waitMetOf(pull({ timelineItems: { nodes: [{ createdAt: ago(DAY), afterCommit: { oid: HEAD } }] } })), false);
});

test("the wait never counts from a date a committer sets: an old commit date, push date or author date proves nothing", async () => {
  const forged = { committedDate: ago(400 * DAY), pushedDate: ago(400 * DAY), authoredDate: ago(400 * DAY) };
  assert.equal(await waitMetOf(withCommit({ ...forged, checkSuites: { nodes: [suite(DAY)] } })), false);
  for (const checkSuites of [{ nodes: [] }, { nodes: null }, null, undefined]) assert.equal(await waitMetOf(withCommit({ ...forged, checkSuites })), false);
  assert.equal(await waitMetOf(bare([])), false);
});

test("a check suite no push of this head started, a force push of another commit and an unreadable time are no record of a push of this head", async () => {
  const strangers = [suite(30 * DAY, "elsewhere"), { createdAt: ago(30 * DAY), push: null }, { createdAt: ago(30 * DAY) }, { createdAt: "not a date", push: { nextSha: HEAD } }, { push: { nextSha: HEAD } }];
  assert.equal(await waitMetOf(withCommit({ checkSuites: { nodes: strangers } })), false);
  assert.equal(await waitMetOf(pull({ timelineItems: { nodes: [{ createdAt: ago(DAY), afterCommit: { oid: "elsewhere" } }, { createdAt: ago(DAY), afterCommit: null }] } })), true);
});

test("the latest push record of this head sets the wait, so a push-started suite after an older one restarts it", async () => {
  assert.equal(await waitMetOf(withCommit({ checkSuites: { nodes: [suite(20 * DAY), suite(DAY)] } })), false);
  assert.equal(await waitMetOf(withCommit({ checkSuites: { nodes: [suite(DAY), suite(20 * DAY)] } })), false);
});

test("recordedPush answers the text of the latest push record of the head and null when there is none, even for a head with no name", () => {
  const at = (day) => `2026-11-${day}T00:00:00Z`;
  assert.equal(recordedPush({ headSha: "h" }), null);
  assert.equal(recordedPush({ headSha: "h", forcePushes: [{ oid: "x", at: at(20) }], suites: [{ nextSha: "x", at: at(20) }] }), null);
  assert.equal(recordedPush({ headSha: "h", forcePushes: [{ oid: "h", at: at(10) }], suites: [{ nextSha: "h", at: at(12) }, { nextSha: "h", at: at(11) }] }), at(12));
  assert.equal(recordedPush({ headSha: "h", forcePushes: [{ oid: "h", at: at(14) }], suites: [{ nextSha: "h", at: at(12) }] }), at(14));
  assert.equal(recordedPush({ headSha: undefined, forcePushes: [{ oid: undefined, at: at(10) }], suites: [{ nextSha: undefined, at: at(10) }] }), null);
  assert.equal(recordedPush({ headSha: "", forcePushes: [{ oid: "", at: at(10) }] }), null);
});

test("C145: only required checks that succeeded count, and a pull request without any check counts none", async () => {
  assert.equal((await factsOf(pull()).scopeFacts({ number: 7 })).checksSucceeded, 2);
  assert.equal((await factsOf(withCommit({ statusCheckRollup: null })).scopeFacts({ number: 7 })).checksSucceeded, 0);
  assert.equal((await factsOf(withCommit({ statusCheckRollup: { contexts: { nodes: [{ __typename: "CheckRun", name: "a", conclusion: "SUCCESS", isRequired: false }] } } })).scopeFacts({ number: 7 })).checksSucceeded, 0);
});

test("the update type comes from the trailer first, then the title, and is unknown otherwise", () => {
  assert.equal(updateOf("x\n\nupdate-type: version-update:semver-major", "Bump x from 1.0.0 to 1.1.0"), "major");
  assert.equal(updateOf("x", "Bump x from 1.2.3 to 2.0.0"), "major");
  assert.equal(updateOf("x", "Bump x from 1.2.3 to 1.3.0"), "minor");
  assert.equal(updateOf("x", "Bump x from v1.2.3 to v1.2.4"), "patch");
  assert.equal(updateOf("x", "Bump x from 1.2 to 1.3"), "minor");
  for (const [message, title] of [["x", "chore: tidy"], [undefined, undefined], [null, "Bump x from 1.2.3 to 1.2.3"], ["update-type: version-update:semver-weird", "t"]]) assert.equal(updateOf(message, title), "unknown");
});

test("an issue is not a pull request and a number that does not resolve is unreadable", async () => {
  assert.deepEqual(await factsOf({ viewer: { login: "octo" }, repository: { defaultBranchRef: { name: "main" }, issueOrPullRequest: { __typename: "Issue" } } }).scopeFacts({ number: 3 }), { kind: "issue" });
  const missing = new RequestFailed("calmer: github answered 200: Could not resolve to an issue or pull request with the number of 999.", { status: 200, verdict: "graphql" });
  assert.deepEqual(await factsOf(missing).scopeFacts({ number: 999 }), { kind: "unreadable" });
  assert.deepEqual(await factsOf({ viewer: { login: "octo" }, repository: { issueOrPullRequest: null } }).scopeFacts({ number: 999 }), { kind: "unreadable" });
});

test("a failure that says nothing about the number gives no facts instead of a guess", async () => {
  for (const error of [new RequestFailed("calmer: github answered 502", { status: 502, verdict: "server" }), new RequestFailed("calmer: github answered 200: Field 'x' doesn't exist", { status: 200, verdict: "graphql" }), new Error("socket closed"), new RequestFailed("calmer: github answered no response", { verdict: "transport" })]) {
    assert.equal(await factsOf(error).scopeFacts({ number: 7 }), null, error.message);
  }
});

test("no number, a number that is not a whole positive one or a malformed repo make no call", async () => {
  for (const input of [{}, { number: null }, { number: 0 }, { number: -2 }, { number: 1.5 }, { number: "7" }, { number: 7, repo: "acme" }, { number: 7, repo: "/widgets" }]) {
    const { calls, scopeFacts } = factsOf(pull());
    assert.equal(await scopeFacts(input), null, JSON.stringify(input));
    assert.equal(calls.length, 0, JSON.stringify(input));
  }
  assert.equal(await factsOf(pull()).scopeFacts(), null);
});

test("another repository is read under its own owner and name", async () => {
  const { calls, scopeFacts } = factsOf(pull());
  await scopeFacts({ repo: "other/tools", number: 4 });
  assert.deepEqual(calls[0].variables, { owner: "other", name: "tools", number: 4 });
});

test("a read that does not answer within the wait gives no facts, and the wait never exceeds the scope read ceiling", async () => {
  assert.equal(SCOPE_READ_MS, 30_000);
  const hung = factsOf(() => new Promise(() => {}));
  assert.equal(await hung.scopeFacts({ number: 7, maxWaitMs: 20 }), null);
});

test("a bot author that already carries the suffix is not suffixed twice and a human keeps the login", async () => {
  assert.equal((await factsOf(pull({ author: { __typename: "Bot", login: "renovate[bot]" } })).scopeFacts({ number: 7 })).author, "renovate[bot]");
  assert.equal((await factsOf(pull({ author: { __typename: "User", login: "octo" } })).scopeFacts({ number: 7 })).author, "octo");
  assert.equal((await factsOf(pull({ author: null })).scopeFacts({ number: 7 })).author, null);
});
