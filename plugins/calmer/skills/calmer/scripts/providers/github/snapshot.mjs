import { readFileSync } from "node:fs";
import { botNamed, teamNamed } from "../../core/reviewers/identity.mjs";
import { updateOf } from "./guard/scope-facts.mjs";
import { textDigest } from "../../core/outcomes/round-apply.mjs";
import { ownersOfPaths, parseCodeowners } from "../../core/reviewers/codeowners.mjs";
import { accessOf, needsPermissionRead, pushedAt, requiredRows, threadSeverity } from "../../core/reviewers/facts.mjs";
import { recordedPush } from "./guard/scope-facts.mjs";

const PAST_ROLLUP = "statusCheckRollup { state contexts(first: 100) { pageInfo { hasNextPage } nodes { __typename ... on CheckRun { name status conclusion isRequired(pullRequestNumber: $number) } ... on StatusContext { context state isRequired(pullRequestNumber: $number) } } } }";

export const SNAPSHOT_QUERY = String.raw`query Snapshot($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    viewerPermission
    pullRequest(number: $number) {
      id
      isDraft
      merged
      closed
      headRefOid
      reviewDecision
      mergeStateStatus
      updatedAt
      authorAssociation
      title
      author { ...Who }
      assignees(first: 20) { nodes { ...Who } }
      files(first: 100) { pageInfo { hasNextPage } nodes { path } }
      reviewRequests(first: 100) { nodes { requestedReviewer { ...Asked } } }
      reviews(last: 100) { nodes { state submittedAt authorAssociation author { ...Who } commit { oid } } }
      reviewThreads(first: 100) { pageInfo { hasNextPage } nodes { id isResolved isOutdated comments(first: 100) { pageInfo { hasNextPage } nodes { body authorAssociation lastEditedAt author { ...Who } editor { login } } } } }
      timelineItems(last: 100, itemTypes: [READY_FOR_REVIEW_EVENT, REVIEW_REQUESTED_EVENT, REVIEW_REQUEST_REMOVED_EVENT, HEAD_REF_FORCE_PUSHED_EVENT]) {
        nodes {
          __typename
          ... on ReadyForReviewEvent { createdAt }
          ... on ReviewRequestedEvent { createdAt requestedReviewer { ...Asked } }
          ... on ReviewRequestRemovedEvent { createdAt requestedReviewer { ...Asked } }
          ... on HeadRefForcePushedEvent { createdAt afterCommit { oid } beforeCommit { oid ${PAST_ROLLUP} } }
        }
      }
      head: commits(last: 1) { nodes { commit { oid checkSuites(last: 100) { nodes { createdAt push { nextSha } } } statusCheckRollup { state contexts(first: 100) { pageInfo { hasNextPage } nodes { __typename ... on CheckRun { name status conclusion summary isRequired(pullRequestNumber: $number) checkSuite { workflowRun { runAttempt } } } ... on StatusContext { context state isRequired(pullRequestNumber: $number) } } } } } } }
      recent: commits(last: 20) { nodes { commit { oid ${PAST_ROLLUP} } } }
      headMessage: commits(last: 1) { nodes { commit { oid message } } }
      mergeQueueEntry { position state }
      baseRef {
        branchProtectionRule { requiredStatusCheckContexts }
        rules(first: 30) { nodes { type parameters { ... on RequiredStatusChecksParameters { requiredStatusChecks { context } } } } }
        target { ... on Commit { dotGithub: file(path: ".github/CODEOWNERS") { ...Owners } root: file(path: "CODEOWNERS") { ...Owners } docs: file(path: "docs/CODEOWNERS") { ...Owners } } }
      }
    }
  }
}
fragment Who on Actor { __typename login ... on Node { id } }
fragment Asked on RequestedReviewer { __typename ... on Team { slug organization { login } } ... on Node { id } ... on Actor { login } }
fragment Owners on TreeEntry { object { ... on Blob { text } } }
`;

export class SnapshotLimitError extends Error {
  constructor(what) {
    super(`calmer: this pull request has more ${what} than one snapshot can read`);
    this.name = "SnapshotLimitError";
  }
}

const CODEOWNER_FILES = Object.freeze(["dotGithub", "root", "docs"]);
const GHOST = Object.freeze({ id: "ghost", login: "ghost", kind: "unknown", association: "none", writeAccess: false });
const PROCESS_SEEN = new Map();
const mapped = (table, key, fallback) => table?.[key] ?? fallback;
const nodes = (connection) => connection?.nodes ?? [];
const distinct = (items, keyOf) => items.filter((item, at) => items.findIndex((other) => keyOf(other) === keyOf(item)) === at);

function whole(connection, what) {
  if (connection?.pageInfo?.hasNextPage === true) throw new SnapshotLimitError(what);
  return nodes(connection);
}

function readPerson(actor, associationWord, ctx) {
  if (!actor) return { person: { ...GHOST }, unreadable: false };
  const association = mapped(ctx.mapping.association, associationWord, "none");
  const { writeAccess, unreadable } = accessOf({ association, permission: ctx.permissions.get(String(actor.login).toLowerCase()), isWrite: ctx.isWrite });
  const kind = mapped(ctx.mapping.personKind, actor.__typename, "unknown");
  return { person: { id: actor.id ?? actor.login, login: kind === "bot" ? botNamed(actor.login) : actor.login, kind, association, writeAccess }, unreadable };
}

const personOf = (actor, associationWord, ctx) => readPerson(actor, associationWord, ctx).person;

function threadOf(thread, ctx) {
  const comments = nodes(thread.comments);
  const readers = comments.map((comment) => readPerson(comment.author, comment.authorAssociation, ctx));
  const author = readers[0]?.person ?? { ...GHOST };
  const unavailable = thread.comments?.pageInfo?.hasNextPage === true || readers.some((reader, index) => reader.unreadable && (index === 0 || reader.person.id !== ctx.authorId));
  const last = comments.at(-1);
  return {
    id: thread.id, author, resolved: thread.isResolved, outdated: thread.isOutdated, lastAuthor: readers.at(-1)?.person ?? author,
    commenters: distinct(readers.map((reader) => reader.person), (person) => person.id),
    severity: threadSeverity({ firstComment: comments[0], authorKind: author.kind, severityMap: ctx.severityMap }),
    ...(typeof last?.body === "string" ? { lastDigest: textDigest(last.body) } : {}),
    ...(unavailable ? { unavailable: true } : {}),
  };
}

const INFRA_RESULTS = Object.freeze(["timed_out", "cancelled"]);
const LOST_RUNNER = Object.freeze(JSON.parse(readFileSync(new URL("./mapping.json", import.meta.url), "utf8")).failure.lostRunner);

function failureClassOf(result, summary) {
  if (INFRA_RESULTS.includes(result)) return "infra";
  if (result !== "failure") return null;
  const text = String(summary ?? "").toLowerCase();
  return LOST_RUNNER.some((phrase) => text.includes(phrase)) ? "infra" : "test";
}

function checkRunRow(node, ctx) {
  const result = node.status === "COMPLETED" ? mapped(ctx.mapping.checkResult, node.conclusion, "failure") : null;
  return { name: node.name, required: node.isRequired === true, state: mapped(ctx.mapping.checkState, node.status, "running"), result, attempt: node.checkSuite?.workflowRun?.runAttempt ?? null, failureClass: failureClassOf(result, node.summary) };
}

function checkRows(commit, ctx, required) {
  const rollup = commit?.statusCheckRollup ?? null;
  const contexts = rollup === null ? [] : whole(rollup.contexts, "checks");
  const rows = contexts.map((node) => (node.__typename === "CheckRun"
    ? checkRunRow(node, ctx)
    : { name: node.context, required: node.isRequired === true, ...mapped(ctx.mapping.statusContext, node.state, { state: "running", result: null }), attempt: null, failureClass: null }));
  const ci = contexts.length === 0 ? { state: "missing", result: null } : mapped(ctx.mapping.rollup, rollup.state, { state: "running", result: null });
  return { ci, checks: [...rows, ...requiredRows({ reported: rows.map((row) => row.name), required })] };
}

function askedName(reviewer, ctx) {
  if (reviewer.__typename === "Team") return teamNamed(reviewer.organization?.login, reviewer.slug);
  return mapped(ctx.mapping.personKind, reviewer.__typename, "unknown") === "bot" ? botNamed(reviewer.login) : reviewer.login;
}

function timelineOf(pull, ctx) {
  const events = nodes(pull.timelineItems);
  const readyAt = events.filter((event) => event.__typename === "ReadyForReviewEvent").map((event) => event.createdAt).sort().at(-1) ?? null;
  const latest = new Map();
  for (const event of events) {
    const id = event.requestedReviewer?.id;
    if (id === undefined) continue;
    if (event.__typename === "ReviewRequestedEvent") latest.set(id, { reviewer: event.requestedReviewer, at: event.createdAt });
    else if (event.__typename === "ReviewRequestRemovedEvent") latest.delete(id);
  }
  const asked = [...latest.entries()].filter(([, row]) => readyAt === null || row.at >= readyAt).map(([id, row]) => ({ kind: row.reviewer.__typename === "Team" ? "team" : mapped(ctx.mapping.personKind, row.reviewer.__typename, "unknown"), id, login: askedName(row.reviewer, ctx), at: row.at }));
  const forcePushes = events.filter((event) => event.__typename === "HeadRefForcePushedEvent").map((event) => ({ oid: event.afterCommit?.oid, at: event.createdAt, replaced: event.beforeCommit ?? null }));
  return { readyAt, asked, forcePushes, requestedAt: (id) => latest.get(id)?.at ?? ctx.nowIso };
}

function pendingRequests(pull, ctx, timeline) {
  const reviewers = nodes(pull.reviewRequests).map((node) => node.requestedReviewer).filter(Boolean);
  const teamPerson = (team) => ({ id: team.id, login: teamNamed(team.organization?.login, team.slug), kind: "unknown", association: "none", writeAccess: false });
  return {
    requested: reviewers.map((reviewer) => ({ who: reviewer.__typename === "Team" ? teamPerson(reviewer) : personOf(reviewer, "NONE", ctx), at: timeline.requestedAt(reviewer.id) })),
    requestedTeams: reviewers.filter((reviewer) => reviewer.__typename === "Team").map((team) => ({ id: team.id, slug: teamNamed(team.organization?.login, team.slug) })),
  };
}

function codeownersOf(base, paths) {
  const found = CODEOWNER_FILES.map((name) => base?.target?.[name]?.object?.text).find((text) => typeof text === "string");
  return found === undefined ? null : ownersOfPaths(parseCodeowners(found), paths);
}

function requiredCheckFailed(commit, ctx, required) {
  const contexts = commit.statusCheckRollup.contexts;
  if (nodes(contexts).length === 0 || contexts.pageInfo?.hasNextPage === true) return true;
  return checkRows(commit, ctx, required).checks.some((row) => row.required && row.result === "failure");
}

function historyOf(pull, ctx, reviews, timeline, required) {
  const head = pull.headRefOid;
  const red = (state) => mapped(ctx.mapping.rollup, state, {}).result === "failure";
  const replaced = timeline.forcePushes.map((push) => push.replaced);
  const seen = [...nodes(pull.recent).map((node) => node.commit), ...replaced].filter((commit) => commit?.oid && commit.oid !== head && red(commit.statusCheckRollup?.state) && requiredCheckFailed(commit, ctx, required));
  const drivesFixLoop = (review) => {
    const { person, unreadable } = readPerson(review.author, review.authorAssociation, ctx);
    return person.kind === "bot" || person.writeAccess === true || unreadable;
  };
  return {
    ciRedHeads: distinct(seen.map((commit) => commit.oid), (oid) => oid),
    reviewRedHeads: distinct(reviews.filter((review) => mapped(ctx.mapping.reviewState, review.state, "pending") === "changes_requested" && review.commit?.oid && review.commit.oid !== head && drivesFixLoop(review)).map((review) => review.commit.oid), (oid) => oid),
  };
}

export function loginsToRead(pull, mapping) {
  const found = new Map();
  const consider = (actor, associationWord) => {
    if (actor?.login && needsPermissionRead(mapped(mapping.association, associationWord, "none"))) found.set(actor.login.toLowerCase(), actor.login);
  };
  consider(pull.author, pull.authorAssociation);
  for (const review of nodes(pull.reviews)) consider(review.author, review.authorAssociation);
  for (const thread of nodes(pull.reviewThreads)) for (const comment of nodes(thread.comments)) consider(comment.author, comment.authorAssociation);
  return [...found.values()];
}

function queueOf(pull, mapping) {
  if (pull.merged === true) return { position: 0, state: "merged" };
  if (pull.closed === true) return { position: 0, state: "closed" };
  const entry = pull.mergeQueueEntry;
  return entry ? { position: entry.position, state: mapped(mapping.queueState, entry.state, String(entry.state).toLowerCase()) } : null;
}

export function buildSnapshot(repository, { ref, mapping, permissions = new Map(), severityMap = {}, seen = PROCESS_SEEN, nowIso }) {
  const pull = repository.pullRequest;
  const writeWords = mapping.writePermissions ?? [];
  const ctx = { mapping, permissions, severityMap, nowIso, authorId: pull.author ? (pull.author.id ?? pull.author.login) : null, isWrite: (words) => words.some((entry) => writeWords.includes(entry.toLowerCase())) };
  const base = pull.baseRef;
  const timeline = timelineOf(pull, ctx);
  const reviews = nodes(pull.reviews);
  const paths = nodes(pull.files).map((file) => file.path);
  const required = [...new Set([...(base?.branchProtectionRule?.requiredStatusCheckContexts ?? []), ...nodes(base?.rules).flatMap((rule) => (rule.parameters?.requiredStatusChecks ?? []).map((check) => check.context))])];
  const headCommit = nodes(pull.head).map((node) => node.commit).find((commit) => commit.oid === pull.headRefOid);
  const pending = pendingRequests(pull, ctx, timeline);
  return {
    id: ref.id, headSha: pull.headRefOid, headPushedAt: pushedAt({ forcePushes: timeline.forcePushes, headSha: pull.headRefOid, seen, nowIso }),
    viewerPermission: mapped(mapping.viewerPermission, repository.viewerPermission, "read"), draft: pull.isDraft === true,
    ...checkRows(headCommit, ctx, required),
    reviews: reviews.map((review) => ({ author: personOf(review.author, review.authorAssociation, ctx), state: mapped(mapping.reviewState, review.state, "pending"), sha: review.commit?.oid ?? "unknown", at: review.submittedAt ?? nowIso })),
    threads: whole(pull.reviewThreads, "review threads").map((thread) => threadOf(thread, ctx)),
    requested: pending.requested,
    decision: mapped(mapping.decision, pull.reviewDecision, "none"), mergeState: mapped(mapping.mergeState, pull.mergeStateStatus, "unknown"),
    queue: queueOf(pull, mapping),
    history: historyOf(pull, ctx, reviews, timeline, required), author: personOf(pull.author, pull.authorAssociation, ctx), updatedAt: pull.updatedAt,
    update: updateOf(nodes(pull.headMessage).map((node) => node.commit).find((commit) => commit.oid === pull.headRefOid)?.message, pull.title),
    review: {
      nodeId: pull.id, readyAt: timeline.readyAt, asked: timeline.asked, assignees: nodes(pull.assignees).map((actor) => personOf(actor, "NONE", ctx)),
      requestedTeams: pending.requestedTeams, paths, pathsComplete: pull.files?.pageInfo?.hasNextPage !== true,
      codeowners: codeownersOf(base, paths), rules: nodes(base?.rules).map((rule) => mapping.rules?.[rule.type]).filter(Boolean),
      pushRecordedAt: recordedPush({ headSha: pull.headRefOid, forcePushes: timeline.forcePushes, suites: nodes(headCommit?.checkSuites).map((suite) => ({ nextSha: suite.push?.nextSha, at: suite.createdAt })) }),
    },
  };
}

async function readPermissions({ rest, ref, logins }) {
  const found = new Map();
  for (const login of logins) {
    try {
      const body = await rest(`/repos/${ref.owner}/${ref.repo}/collaborators/${encodeURIComponent(login)}/permission`);
      const given = [body?.role_name, body?.permission].filter((entry) => typeof entry === "string");
      found.set(login.toLowerCase(), given.length > 0 ? given : null);
    } catch {
      found.set(login.toLowerCase(), null);
    }
  }
  return found;
}

export async function readSnapshot({ graphql, rest, ref, mapping, severityMap = {}, seen = PROCESS_SEEN, now = Date.now }) {
  const data = await graphql(SNAPSHOT_QUERY, { owner: ref.owner, name: ref.repo, number: ref.number });
  const repository = data?.repository;
  if (!repository?.pullRequest) throw new Error(`calmer: ${ref.id} was not found`);
  const permissions = await readPermissions({ rest, ref, logins: loginsToRead(repository.pullRequest, mapping) });
  return buildSnapshot(repository, { ref, mapping, permissions, severityMap, seen, nowIso: new Date(now()).toISOString() });
}
