import { RequestFailed } from "../../../core/request/errors.mjs";

export const SCOPE_READ_MS = 30_000;
export const WAIT_DAYS = 14;
const DAY_MS = 86_400_000;
const TYPE_LINE = /update-type:\s*version-update:semver-(patch|minor|major)/i;
const TITLE_VERSIONS = /\bfrom v?(\d+)\.(\d+)(?:\.(\d+))?\S* to v?(\d+)\.(\d+)(?:\.(\d+))?/i;
const UNREADABLE = /could not resolve to an? (?:issue|pullrequest|node)/i;

const QUERY = "query ChangeHostScope($owner: String!, $name: String!, $number: Int!){viewer{login} repository(owner: $owner, name: $name){defaultBranchRef{name} issueOrPullRequest(number: $number){__typename ... on PullRequest{headRefName headRefOid title headRepository{nameWithOwner} baseRepository{nameWithOwner} author{__typename login} commits(last: 1){nodes{commit{message statusCheckRollup{contexts(first: 100){nodes{__typename ... on CheckRun{name conclusion isRequired(pullRequestNumber: $number)} ... on StatusContext{context state isRequired(pullRequestNumber: $number)}}}} checkSuites(last: 100){nodes{createdAt push{nextSha}}}}}} timelineItems(last: 100, itemTypes: [HEAD_REF_FORCE_PUSHED_EVENT]){nodes{... on HeadRefForcePushedEvent{createdAt afterCommit{oid}}}} reviews(last: 30){nodes{author{login} state}}}}}}";

export function updateOf(message, title) {
  const typed = TYPE_LINE.exec(String(message ?? ""));
  if (typed !== null) return typed[1].toLowerCase();
  const versions = TITLE_VERSIONS.exec(String(title ?? ""));
  if (versions === null) return "unknown";
  const [from, to] = [versions.slice(1, 4).map((part) => Number(part ?? 0)), versions.slice(4, 7).map((part) => Number(part ?? 0))];
  if (from[0] !== to[0]) return "major";
  if (from[1] !== to[1]) return "minor";
  return from[2] !== to[2] ? "patch" : "unknown";
}

const loginOf = (actor) => (actor === null || actor === undefined ? null : actor.__typename === "Bot" && !actor.login.endsWith("[bot]") ? `${actor.login}[bot]` : actor.login);
const stamped = (at) => ({ at, ms: typeof at === "string" ? Date.parse(at) : Number.NaN });
const nodesOf = (connection) => (Array.isArray(connection?.nodes) ? connection.nodes : []);
const forcePushesOf = (connection) => nodesOf(connection).map((node) => ({ oid: node?.afterCommit?.oid, at: node?.createdAt }));
const suitesOf = (connection) => nodesOf(connection).map((node) => ({ nextSha: node?.push?.nextSha, at: node?.createdAt }));

export function recordedPush({ headSha, forcePushes = [], suites = [] }) {
  if (typeof headSha !== "string" || headSha === "") return null;
  const records = [
    ...forcePushes.filter((event) => event.oid === headSha).map((event) => stamped(event.at)),
    ...suites.filter((suite) => suite.nextSha === headSha).map((suite) => stamped(suite.at)),
  ].filter((record) => Number.isFinite(record.ms));
  return records.length === 0 ? null : records.reduce((best, record) => (record.ms > best.ms ? record : best)).at;
}

function requiredSuccesses(commit) {
  const nodes = commit?.statusCheckRollup?.contexts?.nodes ?? [];
  return nodes.filter((node) => node.isRequired === true && (node.__typename === "StatusContext" ? node.state === "SUCCESS" : node.conclusion === "SUCCESS")).length;
}

function pullFacts(node, { repository, viewer, now }) {
  const commit = node.commits?.nodes?.[0]?.commit ?? null;
  const pushed = recordedPush({ headSha: node.headRefOid, forcePushes: forcePushesOf(node.timelineItems), suites: suitesOf(commit?.checkSuites) });
  return {
    kind: "pull-request",
    headBranch: node.headRefName,
    defaultBranch: repository.defaultBranchRef?.name ?? null,
    headRepo: node.headRepository?.nameWithOwner ?? null,
    baseRepo: node.baseRepository?.nameWithOwner ?? null,
    author: loginOf(node.author),
    viewer: viewer.login,
    update: updateOf(commit?.message, node.title),
    waitMet: pushed !== null && now() - Date.parse(pushed) >= WAIT_DAYS * DAY_MS,
    checksSucceeded: requiredSuccesses(commit),
    headSha: node.headRefOid,
    reviews: (node.reviews?.nodes ?? []).map((review) => ({ login: loginOf(review.author), state: String(review.state).toLowerCase() })),
  };
}

function shape(data, now) {
  const found = data?.repository?.issueOrPullRequest ?? null;
  if (found === null) return { kind: "unreadable" };
  if (found.__typename === "PullRequest") return pullFacts(found, { repository: data.repository, viewer: data.viewer, now });
  return { kind: "issue" };
}

export function createScopeFacts({ transport, identity, now = Date.now }) {
  return async function scopeFacts({ repo = null, number = null, maxWaitMs = SCOPE_READ_MS } = {}) {
    if (!Number.isInteger(number) || number < 1) return null;
    const [owner, name] = repo === null ? [identity.owner, identity.repo] : String(repo).split("/");
    if (!owner || !name) return null;
    const limit = Math.min(maxWaitMs, SCOPE_READ_MS);
    let timer = null;
    const expired = new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), limit);
    });
    const read = transport.graphql(QUERY, { owner, name, number }, { hook: true, maxWaitMs: limit }).then(({ body }) => shape(body.data, now), (error) => (error instanceof RequestFailed && error.verdict === "graphql" && UNREADABLE.test(error.message) ? { kind: "unreadable" } : null));
    try {
      return await Promise.race([read, expired]);
    } finally {
      clearTimeout(timer);
    }
  };
}
