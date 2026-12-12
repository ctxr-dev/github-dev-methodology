import assert from "node:assert/strict";
import { test } from "node:test";
import { checkSnapshot } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { SNAPSHOT_QUERY, SnapshotLimitError, buildSnapshot, loginsToRead, readSnapshot } from "../../plugins/calmer/skills/calmer/scripts/providers/github/snapshot.mjs";
import { HEAD, MAPPING, NOW, REF, actor, botComment, comment, contextOf, rawOf, run, threadOf } from "./lib/raw.mjs";

const build = (raw = rawOf(), extra = {}) => buildSnapshot(raw, contextOf(extra));
const checksOf = (nodes, extra = {}) => ({ head: { nodes: [{ commit: { oid: HEAD, statusCheckRollup: { state: "SUCCESS", contexts: { pageInfo: { hasNextPage: false }, nodes } } } }] }, ...extra });
const memberThread = (login, association = "MEMBER") => threadOf([comment(login, { authorAssociation: association })]);
const access = (words) => new Map([["mia", words]]);

test("a built snapshot satisfies the frozen snapshot contract and carries the review facts", () => {
  const snapshot = build();
  assert.deepEqual(checkSnapshot(snapshot), []);
  assert.deepEqual([snapshot.id, snapshot.headSha, snapshot.viewerPermission, snapshot.draft, snapshot.mergeState, snapshot.decision, snapshot.queue], ["github.com/o/r#7", HEAD, "write", false, "clean", "none", null]);
  assert.deepEqual(snapshot.review, { nodeId: "PR_1", readyAt: null, asked: [], assignees: [], requestedTeams: [], paths: ["src/a.js"], pathsComplete: true, codeowners: null, rules: [], pushRecordedAt: null });
});

test("the snapshot names the update a dependency pull request makes, from the head commit message first and the title second", () => {
  const typed = { nodes: [{ commit: { oid: HEAD, message: "Bump x\n\nupdate-type: version-update:semver-minor" } }] };
  assert.equal(build(rawOf({ title: "Bump x from 1.2.0 to 2.0.0", headMessage: typed })).update, "minor");
  assert.equal(build(rawOf({ title: "Bump x from 1.2.0 to 2.0.0" })).update, "major");
  assert.equal(build(rawOf({ title: "feat: add a thing" })).update, "unknown");
  for (const field of ["title", "headMessage: commits(last: 1)"]) assert.ok(SNAPSHOT_QUERY.includes(field), field);
});

test("the query is one string that names the fields the snapshot reads", () => {
  for (const field of ["viewerPermission", "reviewThreads", "lastEditedAt", "editor", "isRequired", "requiredStatusCheckContexts", "READY_FOR_REVIEW_EVENT", "HEAD_REF_FORCE_PUSHED_EVENT", "mergeQueueEntry", "CODEOWNERS", "checkSuites", "nextSha"]) assert.ok(SNAPSHOT_QUERY.includes(field), field);
  assert.equal(SNAPSHOT_QUERY.includes("`"), false);
  assert.ok(SNAPSHOT_QUERY.includes("... on Team { slug organization { login } }"));
});

test("a required check name with no run on the head gets a missing row, and a status context is a check too", () => {
  const raw = rawOf({ ...checksOf([run("test"), { __typename: "StatusContext", context: "ci/legacy", state: "SUCCESS", isRequired: false }]), baseRef: { branchProtectionRule: { requiredStatusCheckContexts: ["test", "lint"] }, rules: { nodes: [{ type: "REQUIRED_STATUS_CHECKS", parameters: { requiredStatusChecks: [{ context: "deploy" }] } }] }, target: {} } });
  const checks = build(raw).checks;
  assert.deepEqual(checks.map((row) => [row.name, row.state, row.required]), [["test", "completed", true], ["ci/legacy", "completed", false], ["lint", "missing", true], ["deploy", "missing", true]]);
  assert.deepEqual(checkSnapshot(build(raw)), []);
});

test("C145: a null or empty rollup is ci missing, never completed or success", () => {
  const nullRollup = rawOf({ head: { nodes: [{ commit: { oid: HEAD, statusCheckRollup: null } }] } });
  assert.deepEqual(build(nullRollup).ci, { state: "missing", result: null });
  assert.deepEqual(build(rawOf(checksOf([]))).ci, { state: "missing", result: null });
  assert.deepEqual(build(rawOf(checksOf([run("test", { conclusion: "FAILURE" })]))).ci, { state: "completed", result: "success" });
  const pending = rawOf(checksOf([run("test", { status: "IN_PROGRESS", conclusion: null })]));
  assert.equal(build(pending).checks[0].result, null);
  assert.equal(build(rawOf(checksOf([run("test", { conclusion: "SURPRISE" })]))).checks[0].result, "failure");
});

test("C145: the push clock: a force push of this head wins, else the first sighting, and a commit date never counts", () => {
  const seen = new Map();
  const old = rawOf({ head: { nodes: [{ commit: { oid: HEAD, committedDate: "2026-11-29T09:00:00Z", statusCheckRollup: null } }] } });
  assert.equal(build(old, { seen }).headPushedAt, NOW);
  assert.equal(build(old, { seen, nowIso: "2026-12-01T10:00:00.000Z" }).headPushedAt, NOW);
  const forced = rawOf({ timelineItems: { nodes: [{ __typename: "HeadRefForcePushedEvent", createdAt: "2026-12-01T09:00:00Z", afterCommit: { oid: HEAD } }, { __typename: "HeadRefForcePushedEvent", createdAt: "2026-12-01T09:20:00Z", afterCommit: { oid: "c".repeat(40) } }] } });
  assert.equal(build(forced).headPushedAt, "2026-12-01T09:00:00Z");
});

test("R2-RQ-3: the recorded push time is the latest force push or check suite of this head, null with none, and a commit date never counts", () => {
  const suite = (nextSha, createdAt) => ({ createdAt, push: { nextSha } });
  const dated = (suites, extra = {}) => rawOf({ head: { nodes: [{ commit: { oid: HEAD, committedDate: "2025-01-01T00:00:00Z", pushedDate: "2025-01-01T00:00:00Z", checkSuites: { nodes: suites }, statusCheckRollup: null } }] }, ...extra });
  const recorded = (raw) => build(raw, { seen: new Map() }).review.pushRecordedAt;
  assert.equal(recorded(dated([])), null);
  assert.equal(recorded(dated([suite("c".repeat(40), "2026-11-01T00:00:00Z")])), null);
  assert.equal(recorded(dated([suite(HEAD, "2026-11-10T08:00:00Z"), suite(HEAD, "2026-11-10T08:00:02Z")])), "2026-11-10T08:00:02Z");
  const forced = { timelineItems: { nodes: [{ __typename: "HeadRefForcePushedEvent", createdAt: "2026-11-20T09:00:00Z", afterCommit: { oid: HEAD } }] } };
  assert.equal(recorded(dated([suite(HEAD, "2026-11-10T08:00:00Z")], forced)), "2026-11-20T09:00:00Z");
  assert.equal(build(dated([]), { seen: new Map() }).headPushedAt, NOW);
});

test("C171: a member with read access is not write, a member with write is, and an owner needs no read", () => {
  const raw = rawOf({ reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [memberThread("mia"), threadOf([comment("octo")], { id: "T2" })] } });
  const readOnly = build(raw, { permissions: access(["read", "read"]) });
  assert.equal(readOnly.threads[0].author.writeAccess, false);
  assert.equal(readOnly.threads[1].author.writeAccess, true);
  assert.equal(build(raw, { permissions: access(["maintain", "write"]) }).threads[0].author.writeAccess, true);
  assert.equal(build(raw, { permissions: access(["triage", "read"]) }).threads[0].author.writeAccess, false);
});

test("C203: a failed permission read makes the thread unavailable and never outsider text; other threads are untouched", () => {
  const raw = rawOf({ reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [memberThread("mia"), threadOf([comment("octo")], { id: "T2" })] } });
  const snapshot = build(raw, { permissions: new Map([["mia", null]]) });
  assert.deepEqual(snapshot.threads.map((thread) => thread.unavailable), [true, undefined]);
  assert.equal(snapshot.threads[0].author.writeAccess, false);
  assert.equal(build(raw, { permissions: new Map() }).threads[0].unavailable, true);
  const long = rawOf({ reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [{ ...threadOf([comment("octo")]), comments: { pageInfo: { hasNextPage: true }, nodes: [comment("octo")] } }] } });
  assert.equal(build(long).threads[0].unavailable, true);
});

test("a reply by the pull request author does not make a reviewer's thread unavailable when the author's own permission read fails", () => {
  const reply = comment("octo", { authorAssociation: "COLLABORATOR" });
  const raw = rawOf({ authorAssociation: "COLLABORATOR", reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [threadOf([comment("rev"), reply]), threadOf([reply], { id: "T2" }), threadOf([comment("rev"), comment("mia", { authorAssociation: "MEMBER" })], { id: "T3" })] } });
  const snapshot = build(raw, { permissions: new Map() });
  assert.deepEqual(snapshot.threads.map((thread) => thread.unavailable), [undefined, true, true]);
});

test("C214: a bot thread's severity comes from its first comment through the map", () => {
  const read = (comments) => build(rawOf({ reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [threadOf(comments)] } })).threads[0].severity;
  assert.equal(read([botComment("Nit: rename")]), "lower");
  assert.equal(read([botComment("Something unlabelled")]), "top");
  assert.equal(read([botComment("Nit: rename", { lastEditedAt: "2026-12-01T09:20:00Z", editor: { login: "mallory" } })]), "top");
  assert.equal(read([botComment("Nit: rename", { lastEditedAt: "2026-12-01T09:20:00Z", editor: { login: "review-bot" } })]), "lower");
  assert.equal(read([comment("octo", { body: "nit: rename" })]), "top");
  const unreadable = botComment("Nit: rename");
  delete unreadable.editor;
  assert.equal(read([unreadable]), "top");
});

test("a person is read by kind and association from the host words, an unknown word is the safe value, and a deleted account is a ghost", () => {
  const raw = rawOf({ author: { __typename: "Mannequin", login: "imported", id: "m1" }, authorAssociation: "WEIRD", mergeStateStatus: "NEW_WORD", reviewDecision: "NEW_WORD", viewerPermission: "NEW_WORD", reviews: { nodes: [{ state: "APPROVED", submittedAt: null, authorAssociation: "NONE", author: null, commit: null }] } });
  const snapshot = build({ ...raw, viewerPermission: "NEW_WORD" });
  assert.deepEqual(snapshot.author, { id: "m1", login: "imported", kind: "unknown", association: "none", writeAccess: false });
  assert.deepEqual([snapshot.mergeState, snapshot.decision, snapshot.viewerPermission], ["unknown", "none", "read"]);
  assert.deepEqual(snapshot.reviews[0], { author: { id: "ghost", login: "ghost", kind: "unknown", association: "none", writeAccess: false }, state: "approved", sha: "unknown", at: NOW });
  assert.deepEqual(checkSnapshot(snapshot), []);
});

test("a user named like a bot is a human, and a bot is read from its type", () => {
  const raw = rawOf({ reviews: { nodes: [{ state: "COMMENTED", submittedAt: NOW, authorAssociation: "NONE", author: actor("copilot[bot]", "User"), commit: { oid: HEAD } }, { state: "APPROVED", submittedAt: NOW, authorAssociation: "NONE", author: actor("copilot", "Bot"), commit: { oid: HEAD } }] } });
  assert.deepEqual(build(raw).reviews.map((review) => review.author.kind), ["human", "bot"]);
});

test("requests since ready: a team, a person, a removed request and the time of each come from the timeline", () => {
  const dana = { __typename: "User", id: "u-dana", login: "dana" };
  const team = { __typename: "Team", id: "t-web", slug: "web", organization: { login: "acme" } };
  const raw = rawOf({
    isDraft: false,
    reviewRequests: { nodes: [{ requestedReviewer: dana }, { requestedReviewer: team }] },
    timelineItems: { nodes: [
      { __typename: "ReviewRequestedEvent", createdAt: "2026-12-01T08:00:00Z", requestedReviewer: { __typename: "User", id: "u-early", login: "early" } },
      { __typename: "ReadyForReviewEvent", createdAt: "2026-12-01T09:00:00Z" },
      { __typename: "ReviewRequestedEvent", createdAt: "2026-12-01T09:00:01Z", requestedReviewer: team },
      { __typename: "ReviewRequestedEvent", createdAt: "2026-12-01T09:05:00Z", requestedReviewer: dana },
      { __typename: "ReviewRequestedEvent", createdAt: "2026-12-01T09:06:00Z", requestedReviewer: { __typename: "User", id: "u-gone", login: "gone" } },
      { __typename: "ReviewRequestRemovedEvent", createdAt: "2026-12-01T09:07:00Z", requestedReviewer: { __typename: "User", id: "u-gone", login: "gone" } },
    ] },
  });
  const snapshot = build(raw);
  assert.equal(snapshot.review.readyAt, "2026-12-01T09:00:00Z");
  assert.deepEqual(snapshot.review.asked.map((row) => [row.kind, row.login]), [["team", "acme/web"], ["human", "dana"]]);
  assert.deepEqual(snapshot.review.requestedTeams, [{ id: "t-web", slug: "acme/web" }]);
  assert.deepEqual(snapshot.requested.map((row) => [row.who.login, row.who.kind, row.at]), [["dana", "human", "2026-12-01T09:05:00Z"], ["acme/web", "unknown", "2026-12-01T09:00:01Z"]]);
  assert.deepEqual(checkSnapshot(snapshot), []);
});

test("a bot is named login[bot] and a team org/slug in every part of the snapshot, although GitHub sends the bare login and the bare slug", () => {
  const copilot = actor("copilot-pull-request-reviewer", "Bot");
  const leads = { __typename: "Team", id: "t-leads", slug: "leads", organization: { login: "acme" } };
  const raw = rawOf({
    author: actor("dependabot", "Bot"),
    assignees: { nodes: [actor("renovate", "Bot"), actor("dana")] },
    reviewRequests: { nodes: [{ requestedReviewer: copilot }, { requestedReviewer: leads }] },
    reviews: { nodes: [{ state: "COMMENTED", submittedAt: NOW, authorAssociation: "NONE", author: copilot, commit: { oid: HEAD } }] },
    reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [threadOf([botComment("Nit: rename")])] },
    timelineItems: { nodes: [
      { __typename: "ReviewRequestedEvent", createdAt: NOW, requestedReviewer: copilot },
      { __typename: "ReviewRequestedEvent", createdAt: NOW, requestedReviewer: leads },
    ] },
  });
  const snapshot = build(raw);
  assert.deepEqual(snapshot.requested.map((row) => [row.who.id, row.who.login]), [["id-copilot-pull-request-reviewer", "copilot-pull-request-reviewer[bot]"], ["t-leads", "acme/leads"]]);
  assert.deepEqual(snapshot.review.requestedTeams, [{ id: "t-leads", slug: "acme/leads" }]);
  assert.deepEqual(snapshot.review.asked.map((row) => [row.kind, row.login]), [["bot", "copilot-pull-request-reviewer[bot]"], ["team", "acme/leads"]]);
  assert.deepEqual([snapshot.author.login, snapshot.reviews[0].author.login, snapshot.threads[0].author.login], ["dependabot[bot]", "copilot-pull-request-reviewer[bot]", "review-bot[bot]"]);
  assert.deepEqual(snapshot.review.assignees.map((person) => person.login), ["renovate[bot]", "dana"]);
  assert.deepEqual(checkSnapshot(snapshot), []);
});

test("CODEOWNERS: a file gives the owners of the changed paths, no file is null, and a native review rule is listed", () => {
  const owners = { dotGithub: { object: { text: "src/ @dana\n*.md @kim" } }, root: null, docs: null };
  const raw = rawOf({ baseRef: { branchProtectionRule: null, rules: { nodes: [{ type: "COPILOT_CODE_REVIEW", parameters: null }, { type: "PULL_REQUEST", parameters: {} }] }, target: owners } });
  const snapshot = build(raw);
  assert.deepEqual([snapshot.review.codeowners, snapshot.review.rules], [["dana"], ["copilot_code_review"]]);
  assert.equal(build(rawOf({ baseRef: { target: { root: { object: { text: "* @kim" } } } } })).review.codeowners[0], "kim");
  assert.equal(build(rawOf({ baseRef: null })).review.codeowners, null);
  assert.deepEqual(checkSnapshot(build(raw)), []);
});

test("history keeps red heads other than this head, a queue entry is read, and assignees and the file list ride along", () => {
  const red = (oid, state) => ({ commit: { oid, statusCheckRollup: { state } } });
  const raw = rawOf({
    recent: { nodes: [red("b".repeat(40), "FAILURE"), red("c".repeat(40), "SUCCESS"), red(HEAD, "FAILURE"), red("b".repeat(40), "ERROR")] },
    reviews: { nodes: [{ state: "CHANGES_REQUESTED", submittedAt: NOW, authorAssociation: "OWNER", author: actor("octo"), commit: { oid: "d".repeat(40) } }] },
    mergeQueueEntry: { position: 2, state: "AWAITING_CHECKS" }, assignees: { nodes: [{ __typename: "User", login: "asa", id: "u-asa" }] },
    files: { pageInfo: { hasNextPage: true }, nodes: [{ path: "a" }] },
  });
  const snapshot = build(raw);
  assert.deepEqual(snapshot.history, { ciRedHeads: ["b".repeat(40)], reviewRedHeads: ["d".repeat(40)] });
  assert.deepEqual(snapshot.queue, { position: 2, state: "awaiting_checks" });
  assert.deepEqual([snapshot.review.assignees[0].login, snapshot.review.pathsComplete], ["asa", false]);
});

test("more review threads or more checks than one query reads is an error, never a silent cut", () => {
  assert.throws(() => build(rawOf({ reviewThreads: { pageInfo: { hasNextPage: true }, nodes: [] } })), SnapshotLimitError);
  const many = rawOf({ head: { nodes: [{ commit: { oid: HEAD, statusCheckRollup: { state: "SUCCESS", contexts: { pageInfo: { hasNextPage: true }, nodes: [run("test")] } } } }] } });
  assert.throws(() => build(many), /more checks than one snapshot can read/);
});

test("only members and collaborators are read, once each, whatever the number of comments", () => {
  const raw = rawOf({ reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [threadOf([comment("Mia", { authorAssociation: "MEMBER" }), comment("mia", { authorAssociation: "MEMBER" }), comment("cy", { authorAssociation: "COLLABORATOR" }), comment("octo"), comment("drive", { authorAssociation: "NONE" })])] } });
  assert.deepEqual(loginsToRead(raw.pullRequest, MAPPING), ["mia", "cy"]);
});

test("readSnapshot makes one graphql call, one encoded permission read per login, and a failed read is a null that marks the thread", async () => {
  const calls = { graphql: [], rest: [] };
  const raw = rawOf({ reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [threadOf([comment("mia", { authorAssociation: "MEMBER" }), comment("mia", { authorAssociation: "MEMBER" }), comment("co/llab", { authorAssociation: "COLLABORATOR" })])] } });
  const graphql = async (query, variables) => { calls.graphql.push(variables); return { repository: raw }; };
  const rest = async (path) => { calls.rest.push(path); if (path.includes("co%2Fllab")) throw Object.assign(new Error("denied"), { status: 403 }); return { permission: "write", role_name: "write" }; };
  const snapshot = await readSnapshot({ graphql, rest, ref: REF, mapping: MAPPING, seen: new Map(), now: () => Date.parse(NOW) });
  assert.deepEqual(calls.graphql, [{ owner: "o", name: "r", number: 7 }]);
  assert.deepEqual(calls.rest, ["/repos/o/r/collaborators/mia/permission", "/repos/o/r/collaborators/co%2Fllab/permission"]);
  assert.equal(snapshot.threads[0].unavailable, true);
  assert.equal(snapshot.threads[0].commenters.find((person) => person.login === "mia").writeAccess, true);
  assert.equal(snapshot.headPushedAt, NOW);
});

test("readSnapshot says so when the pull request is not there, and an empty permission answer counts as a failed read", async () => {
  await assert.rejects(readSnapshot({ graphql: async () => ({ repository: { pullRequest: null } }), rest: async () => ({}), ref: REF, mapping: MAPPING }), /github.com\/o\/r#7 was not found/);
  const raw = rawOf({ reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [memberThread("mia")] } });
  const snapshot = await readSnapshot({ graphql: async () => ({ repository: raw }), rest: async () => ({}), ref: REF, mapping: MAPPING, seen: new Map() });
  assert.equal(snapshot.threads[0].unavailable, true);
});
