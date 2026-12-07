export const IDENTITY = Object.freeze({ host: "github.com", owner: "acme", repo: "widgets" });
export const SHA = "0123456789abcdef0123456789abcdef01234567";
export const OTHER_SHA = "fedcba9876543210fedcba9876543210fedcba98";

export function stubTransport({ graphql = [], rest = [] } = {}) {
  const calls = [];
  const pick = (table, subject) => table.find(([pattern]) => pattern.test(subject));
  const answered = async (kind, table, subject, args) => {
    calls.push({ kind, subject, args });
    const found = pick(table, subject);
    if (found === undefined) throw new Error(`stub transport: no answer for ${kind} ${subject}`);
    const value = typeof found[1] === "function" ? await found[1](...args) : found[1];
    return { status: 200, body: kind === "graphql" ? { data: value } : value };
  };
  return {
    calls,
    graphql: (query, variables) => answered("graphql", graphql, query, [query, variables]),
    rest: (method, path, options) => answered("rest", rest, `${method} ${path}`, [method, path, options]),
  };
}

export const reviewer = (login, state, at) => ({ author: { id: login, login, kind: "human", association: "member", writeAccess: true }, state, sha: SHA, at });

export const check = (name, state, result, required = true) => ({ name, required, state, result, attempt: 1, failureClass: null });

export const snapshotOf = (change = {}) => ({
  id: "github.com/acme/widgets#7",
  headSha: SHA,
  headPushedAt: "2026-12-01T10:00:00.000Z",
  viewerPermission: "write",
  draft: false,
  ci: { state: "completed", result: "success" },
  checks: [check("build", "completed", "success")],
  reviews: [reviewer("alice", "approved", "2026-12-01T11:00:00.000Z")],
  threads: [],
  requested: [],
  decision: "approved",
  mergeState: "clean",
  queue: null,
  history: { ciRedHeads: [], reviewRedHeads: [] },
  author: { id: "bob", login: "bob", kind: "human", association: "member", writeAccess: true },
  updatedAt: "2026-12-01T11:00:00.000Z",
  ...change,
});

export const pullRequestOf = (change = {}) => ({
  id: "PR_1", isDraft: false, headRefOid: SHA, reviewDecision: null, mergeStateStatus: "CLEAN", updatedAt: "2026-12-01T11:00:00Z", authorAssociation: "OWNER",
  author: { __typename: "User", login: "octo", id: "U1" }, assignees: { nodes: [] }, files: { pageInfo: { hasNextPage: false }, nodes: [{ path: "a.mjs" }] },
  reviewRequests: { nodes: [] }, reviews: { nodes: [] }, reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [] }, timelineItems: { nodes: [] },
  head: { nodes: [{ commit: { oid: SHA, statusCheckRollup: null } }] }, recent: { nodes: [] }, mergeQueueEntry: null, baseRef: null,
  ...change,
});

const ALICE = { __typename: "User", login: "alice", id: "U2" };
const CHECK_RUN = { __typename: "CheckRun", name: "build", status: "COMPLETED", conclusion: "SUCCESS", isRequired: true, checkSuite: { workflowRun: { runAttempt: 1 } } };
const STATUS_CONTEXT = { __typename: "StatusContext", context: "legacy", state: "SUCCESS", isRequired: false };
const THREAD = { id: "T1", isResolved: false, isOutdated: false, comments: { pageInfo: { hasNextPage: false }, nodes: [{ body: "rename this", authorAssociation: "OWNER", lastEditedAt: null, author: ALICE, editor: null }] } };

export const fullPullRequestOf = (change = {}) => pullRequestOf({
  reviewDecision: "APPROVED",
  reviews: { nodes: [{ state: "APPROVED", submittedAt: "2026-12-01T11:00:00Z", authorAssociation: "OWNER", author: ALICE, commit: { oid: SHA } }] },
  reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [THREAD] },
  reviewRequests: { nodes: [{ requestedReviewer: { __typename: "User", login: "carol", id: "U3" } }] },
  head: { nodes: [{ commit: { oid: SHA, statusCheckRollup: { state: "SUCCESS", contexts: { pageInfo: { hasNextPage: false }, nodes: [CHECK_RUN, STATUS_CONTEXT] } } } }] },
  mergeQueueEntry: { position: 1, state: "QUEUED" },
  ...change,
});
