import { jsonResponse, matchPath, notFound } from "../../../../tests/helpers/fake-gh/routes.mjs";
import { materialize } from "../../../../tests/helpers/fake-gh/handlers/mark-ready.mjs";
import { viewerPermission } from "../../../../tests/helpers/fake-gh/handlers/repo-policy.mjs";

export const operation = "e2e-pulls";

const PERMISSION = "/repos/:owner/:repo/collaborators/:login/permission";
const USER = "/users/:login";
const TEAM = "/orgs/:org/teams/:slug";
const NO_PAGE = Object.freeze({ hasNextPage: false });
const nodes = (list) => ({ nodes: list });
const store = (world) => (world.e2ePulls ??= { pulls: {}, collaborators: {}, loads: {} });
const keyOf = (slug, number) => `${slug}#${number}`;

const actorOf = (world, login) => {
  const known = world.reviewDirectory?.users?.[login];
  return { __typename: known?.kind ?? "User", login, id: known?.id ?? `id-${login}` };
};

const askedOf = (row) => (row.kind === "Team" ? { __typename: "Team", slug: row.login, id: row.id } : { __typename: row.kind, login: row.login, id: row.id });

function timelineOf(pull, asked) {
  const ready = asked.readyAt === null || asked.readyAt === undefined ? [] : [{ __typename: "ReadyForReviewEvent", createdAt: asked.readyAt }];
  const requests = asked.asked.map((row) => ({ __typename: "ReviewRequestedEvent", createdAt: row.at, requestedReviewer: askedOf(row) }));
  const head = pull.commits.at(-1);
  const pushes = [{ __typename: "HeadRefForcePushedEvent", createdAt: head.pushedAt, afterCommit: { oid: head.oid } }];
  return nodes([...ready, ...requests, ...pushes]);
}

function contextOf(check) {
  if (check.kind === "StatusContext") return { __typename: "StatusContext", context: check.name, state: check.state, isRequired: check.required === true };
  const workflowRun = { runAttempt: check.attempt ?? 1, databaseId: check.runId ?? null };
  return { __typename: "CheckRun", name: check.name, status: check.status, conclusion: check.conclusion ?? null, summary: check.summary ?? "", isRequired: check.required === true, checkSuite: { workflowRun } };
}

function commitOf(commit, withContexts) {
  const rollup = commit.checks === undefined ? null : { state: commit.rollup, contexts: { pageInfo: NO_PAGE, nodes: commit.checks.map(contextOf) } };
  return { commit: { oid: commit.oid, statusCheckRollup: rollup === null ? null : withContexts ? rollup : { state: rollup.state } } };
}

function threadOf(world, id) {
  const thread = world.threads[id];
  const comments = thread.comments.map((comment) => ({ body: comment.body, authorAssociation: comment.association ?? "MEMBER", lastEditedAt: null, author: actorOf(world, comment.author ?? world.viewer.login), editor: null }));
  return { id, isResolved: thread.isResolved === true, isOutdated: thread.isOutdated === true, comments: { pageInfo: NO_PAGE, nodes: comments } };
}

function baseOf(pull) {
  const file = pull.codeowners === null || pull.codeowners === undefined ? null : { object: { text: pull.codeowners } };
  const contexts = pull.requiredContexts ?? [];
  const rules = (pull.rules ?? []).map((type) => ({ type, parameters: null }));
  return { branchProtectionRule: contexts.length === 0 ? null : { requiredStatusCheckContexts: contexts }, rules: nodes(rules), target: { dotGithub: file, root: file, docs: file } };
}

function pullSource(world, pull) {
  const asked = world.reviewRequests[pull.nodeId];
  materialize(world, asked);
  const reviewerRows = asked.requested.map((row) => ({ requestedReviewer: askedOf(row) }));
  const head = pull.commits.at(-1);
  return {
    id: pull.nodeId, isDraft: asked.draft === true, headRefOid: head.oid, reviewDecision: pull.reviewDecision ?? null, mergeStateStatus: pull.mergeState ?? "CLEAN",
    updatedAt: pull.updatedAt, authorAssociation: pull.authorAssociation ?? "OWNER", author: actorOf(world, pull.author), assignees: nodes((pull.assignees ?? []).map((login) => actorOf(world, login))),
    files: { pageInfo: NO_PAGE, nodes: (pull.files ?? []).map((path) => ({ path })) }, reviewRequests: nodes(reviewerRows),
    reviews: nodes(pull.reviews.map((review) => ({ state: review.state, submittedAt: review.at, authorAssociation: review.association ?? "MEMBER", author: actorOf(world, review.login), commit: { oid: review.oid } }))),
    reviewThreads: { pageInfo: NO_PAGE, nodes: (pull.threadIds ?? []).map((id) => threadOf(world, id)) },
    timelineItems: timelineOf(pull, asked),
    head: nodes([commitOf(head, true)]), recent: nodes(pull.commits.map((commit) => commitOf(commit, false))),
    mergeQueueEntry: null, baseRef: baseOf(pull),
  };
}

const matchesSnapshot = (request) => request.kind === "graphql" && request.graphql.operation === "Snapshot";
const matchesLoad = (request) => request.kind === "graphql" && request.graphql.operation === "ReviewLoad";
const matchesLookup = (request) => request.kind === "rest" && request.method === "GET" && (matchPath(USER, request.path) !== null || matchPath(TEAM, request.path) !== null);
const matchesChecks = (request) => request.kind === "graphql" && request.graphql.operation === null && request.graphql.query.includes("commits(last: 1)") && request.graphql.query.includes("statusCheckRollup");
const matchesPermission = (request) => request.kind === "rest" && request.method === "GET" && matchPath(PERMISSION, request.path) !== null;

export const match = (request) => matchesSnapshot(request) || matchesLoad(request) || matchesLookup(request) || matchesChecks(request) || matchesPermission(request);

function snapshotResponse(request, world) {
  const { owner, name, number } = request.graphql.variables;
  const slug = `${owner}/${name}`;
  const pull = store(world).pulls[keyOf(slug, number)];
  const record = world.repos?.[slug];
  if (record === undefined || pull === undefined) return jsonResponse(200, { data: { repository: record === undefined ? null : { viewerPermission: viewerPermission(record.permissions), pullRequest: null } } });
  return jsonResponse(200, { data: { repository: { viewerPermission: viewerPermission(record.permissions), pullRequest: pullSource(world, pull) } } });
}

function loadResponse(request, world) {
  const login = /review-requested:(\S+)/.exec(request.graphql.variables.search ?? "")?.[1] ?? "";
  return jsonResponse(200, { data: { search: { issueCount: store(world).loads[login] ?? 0 } } });
}

function checksResponse(request, world) {
  const { owner, name, number } = request.graphql.variables;
  const pull = store(world).pulls[keyOf(`${owner}/${name}`, number)];
  if (pull === undefined) return jsonResponse(200, { data: { repository: { pullRequest: null } } });
  const head = pull.commits.at(-1);
  const rollup = head.checks === undefined ? null : { contexts: { pageInfo: NO_PAGE, nodes: head.checks.map(contextOf) } };
  return jsonResponse(200, { data: { repository: { pullRequest: { commits: nodes([{ commit: { statusCheckRollup: rollup } }]) } } } });
}

function lookupResponse(request, world) {
  const user = matchPath(USER, request.path);
  if (user !== null) {
    const known = world.reviewDirectory?.users?.[user.login];
    return known === undefined ? notFound() : jsonResponse(200, { login: user.login, type: known.kind, node_id: known.id });
  }
  const team = matchPath(TEAM, request.path);
  const known = world.reviewDirectory?.teams?.[`${team.org}/${team.slug}`];
  return known === undefined ? notFound() : jsonResponse(200, { slug: team.slug, node_id: known.id });
}

function permissionResponse(request, world) {
  const { login } = matchPath(PERMISSION, request.path);
  const role = store(world).collaborators[login];
  return role === undefined ? notFound() : jsonResponse(200, { permission: role, role_name: role });
}

export function handle(request, world) {
  if (matchesSnapshot(request)) return snapshotResponse(request, world);
  if (matchesLoad(request)) return loadResponse(request, world);
  if (matchesChecks(request)) return checksResponse(request, world);
  if (matchesLookup(request)) return lookupResponse(request, world);
  return permissionResponse(request, world);
}
