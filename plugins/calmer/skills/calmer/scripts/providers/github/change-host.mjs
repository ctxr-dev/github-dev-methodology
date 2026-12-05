import { readFileSync } from "node:fs";
import { createMerge } from "./merge.mjs";
import { createPullLookup, createQueueRead } from "./merge-queue.mjs";
import { createOwnPulls } from "./own-pulls.mjs";
import { createReadText } from "./read-text.mjs";
import { requestReviews } from "./review-requests.mjs";
import { readSnapshot } from "./snapshot.mjs";
import { createStackRead } from "./stack-status.mjs";

const freeze = (value) => {
  if (value !== null && typeof value === "object") for (const inner of Object.values(value)) freeze(inner);
  return Object.freeze(value);
};

export const mapping = freeze(JSON.parse(readFileSync(new URL("./mapping.json", import.meta.url), "utf8")));

export class UnmappedValue extends Error {
  constructor(group, value) {
    super(`calmer: github sent ${JSON.stringify(value)} for ${group}, which mapping.json does not hold`);
    this.name = "UnmappedValue";
    this.group = group;
    this.value = value;
  }
}

export function mapEnum(group, value) {
  const entry = Object.hasOwn(mapping.enums, group) ? mapping.enums[group] : undefined;
  if (entry === undefined) throw new UnmappedValue(group, value);
  if ((value === null || value === undefined) && entry.absent !== undefined) return entry.absent;
  if (typeof value !== "string" || !Object.hasOwn(entry.values, value)) throw new UnmappedValue(group, value);
  return entry.values[value];
}

export const botLogin = (login) => (login.endsWith(mapping.botSuffix) ? login : `${login}${mapping.botSuffix}`);

export function personOf(actor, { association = "NONE", writeAccess = false } = {}) {
  const typename = actor?.__typename ?? "User";
  const login = String(actor?.login ?? "");
  const bot = typename === "Bot" || login.endsWith(mapping.botSuffix);
  const named = bot ? botLogin(login) : login;
  const kind = bot ? "bot" : Object.hasOwn(mapping.actorKinds, typename) ? mapping.actorKinds[typename] : "unknown";
  return { id: actor?.id ?? named, login: named, kind, association: mapEnum("CommentAuthorAssociation", association), writeAccess: writeAccess === true };
}

export function failureClassOf({ result, summary = "" }) {
  if (result === "timed_out" || result === "cancelled") return "infra";
  if (result !== "failure") return null;
  const text = String(summary).toLowerCase();
  return mapping.failure.lostRunner.some((phrase) => text.includes(phrase)) ? "infra" : "test";
}

export function checkOf(raw) {
  if (raw.__typename === "StatusContext") {
    const result = mapEnum("StatusState/result", raw.state);
    return { name: raw.context, required: raw.isRequired === true, state: mapEnum("StatusState/state", raw.state), result, attempt: null, failureClass: failureClassOf({ result }) };
  }
  const result = raw.conclusion === null || raw.conclusion === undefined ? null : mapEnum("CheckConclusionState", raw.conclusion);
  const attempt = raw[mapping.attempt.from];
  return {
    name: raw.name,
    required: raw.isRequired === true,
    state: mapEnum("CheckStatusState", raw.status),
    result,
    [mapping.attempt.to]: Number.isInteger(attempt) ? attempt : null,
    failureClass: result === null ? null : failureClassOf({ result, summary: raw.summary }),
  };
}

const SHA = /^[0-9a-f]{7,64}$/i;
const whole = (value) => Number.isInteger(value) && value >= 1;
const encodePath = (path) => String(path).split("/").map(encodeURIComponent).join("/");

export function createRefUrl({ host, owner, repo }) {
  const base = `https://${host}/${owner}/${repo}`;
  const sha = (value) => {
    if (!SHA.test(String(value))) throw new TypeError("calmer: a commit reference needs a hexadecimal sha");
    return String(value).toLowerCase();
  };
  const number = (value) => {
    if (!whole(value)) throw new TypeError("calmer: a pull request or issue reference needs a whole number");
    return value;
  };
  return (ref) => {
    switch (ref?.kind) {
      case "commit": return `${base}/commit/${sha(ref.sha)}`;
      case "file": return `${base}/blob/${sha(ref.sha)}/${encodePath(ref.path)}#L${number(ref.line)}`;
      case "pr": return `${base}/pull/${number(ref.number)}`;
      case "issue": return `${base}/issues/${number(ref.number)}`;
      default: throw new TypeError(`calmer: refUrl does not know the kind ${JSON.stringify(ref?.kind)}`);
    }
  };
}

const REPLY = "mutation($input: AddPullRequestReviewThreadReplyInput!){addPullRequestReviewThreadReply(input: $input){comment{id url}}}";
const RESOLVE = "mutation($input: ResolveReviewThreadInput!){resolveReviewThread(input: $input){thread{id isResolved}}}";
const NODE_ID = "query($owner: String!, $name: String!, $number: Int!){repository(owner: $owner, name: $name){pullRequest(number: $number){id}}}";
const CHECKS = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      commits(last: 1) { nodes { commit { statusCheckRollup { contexts(first: 100) { pageInfo { hasNextPage } nodes {
        __typename
        ... on CheckRun { name status conclusion summary isRequired(pullRequestNumber: $number) checkSuite { workflowRun { databaseId runAttempt } } }
        ... on StatusContext { context state isRequired(pullRequestNumber: $number) }
      } } } } } }
    }
  }
}`;
const PULL = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      title body baseRefName
      labels(first: 50) { nodes { name } }
      files(first: 100) { pageInfo { hasNextPage } nodes { path additions deletions } }
      commits(first: 100) { pageInfo { hasNextPage } nodes { commit { oid message } } }
    }
  }
}`;

const LOAD_QUERY = "query ReviewLoad($search: String!) { search(query: $search, type: ISSUE, first: 1) { issueCount } }";
const LOAD_LOGIN = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
export const MAX_LOAD_READS = 10;

async function readLoads(graphql, { owner, repo }, logins) {
  const named = (Array.isArray(logins) ? logins : []).filter((login) => typeof login === "string" && LOAD_LOGIN.test(login));
  const wanted = [...new Map(named.map((login) => [login.toLowerCase(), login]))].slice(0, MAX_LOAD_READS);
  const counts = await Promise.all(wanted.map(async ([, login]) => {
    try {
      const found = (await graphql(LOAD_QUERY, { search: `is:pr is:open review-requested:${login} repo:${owner}/${repo}` }))?.search?.issueCount;
      return Number.isInteger(found) && found >= 0 ? found : null;
    } catch {
      return null;
    }
  }));
  return Object.fromEntries(wanted.flatMap(([key], at) => (counts[at] === null ? [] : [[key, counts[at]]])));
}

const text = (value, what) => {
  if (typeof value !== "string" || value.trim() === "") throw new TypeError(`calmer: ${what} must be a non-empty string`);
  return value;
};

const NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;
const HOST = /^[A-Za-z0-9][A-Za-z0-9.-]*$/;
const REF_ID = /^([^/#\s]+)\/([^/#\s]+)\/([^/#\s]+)#(\d+)$/;

export function snapshotTables(source = mapping) {
  const words = (group) => source.enums[group].values;
  const state = words("StatusState/state");
  const result = words("StatusState/result");
  const status = Object.fromEntries(Object.keys(state).map((key) => [key, { state: state[key], result: result[key] }]));
  return freeze({
    personKind: source.actorKinds,
    association: words("CommentAuthorAssociation"),
    reviewState: words("PullRequestReviewState"),
    decision: words("PullRequestReviewDecision"),
    mergeState: words("MergeStateStatus"),
    viewerPermission: words("RepositoryPermission"),
    checkState: words("CheckStatusState"),
    checkResult: words("CheckConclusionState"),
    queueState: words("MergeQueueEntryState"),
    rollup: status,
    statusContext: status,
    rules: source.rules,
    writePermissions: source.writePermissions,
  });
}

export function targetOf(ref, identity) {
  const number = typeof ref === "number" ? ref : Number(ref?.number);
  if (!whole(number)) throw new TypeError("calmer: a pull request reference needs a whole number");
  const parsed = REF_ID.exec(String(ref?.id ?? ""));
  if (ref?.id !== undefined && parsed === null) throw new TypeError("calmer: a pull request reference id reads host/owner/repo#number");
  const given = [ref?.host, ref?.owner, ref?.repo];
  const fallback = [identity.host, identity.owner, identity.repo];
  const from = parsed !== null ? parsed.slice(1, 4) : given.every((part) => part === undefined) ? fallback : given.map((part, at) => part ?? fallback[at]);
  const [host, owner, repo] = [from[0].toLowerCase(), from[1], from[2]];
  if (!HOST.test(host) || !NAME.test(owner) || !NAME.test(repo)) throw new TypeError("calmer: a pull request reference names a host, an owner and a repository in plain words");
  if (host !== String(identity.host).toLowerCase()) throw new TypeError(`calmer: this change host serves ${identity.host} only, not ${host}`);
  return Object.freeze({ id: `${host}/${owner}/${repo}#${number}`, host, owner, repo, number });
}

const runIdOf = (node) => {
  const id = node.checkSuite?.workflowRun?.databaseId;
  return Number.isInteger(id) ? String(id) : null;
};

const flat = (node) => (node.__typename === "CheckRun" ? { ...node, runAttempt: node.checkSuite?.workflowRun?.runAttempt } : node);

function pullOf(raw) {
  return Object.freeze({
    title: raw.title,
    body: raw.body ?? "",
    base: raw.baseRefName,
    labels: Object.freeze(raw.labels.nodes.map((label) => label.name)),
    files: Object.freeze(raw.files.nodes.map((file) => Object.freeze({ path: file.path, additions: file.additions, deletions: file.deletions }))),
    filesComplete: raw.files.pageInfo.hasNextPage !== true,
    commits: Object.freeze(raw.commits.nodes.map((node) => Object.freeze({ sha: node.commit.oid, message: node.commit.message }))),
    commitsComplete: raw.commits.pageInfo.hasNextPage !== true,
  });
}

export function createChangeHost({ transport, identity, severityMap = {}, seen = new Map(), now = Date.now }) {
  const tables = snapshotTables();
  const graphql = async (query, variables) => (await transport.graphql(query, variables)).body.data;
  const get = async (path) => (await transport.rest("GET", String(path).replace(/^\//, ""))).body;
  const target = (ref) => targetOf(ref, identity);
  const ofPull = (found) => ({ owner: found.owner, name: found.repo, number: found.number });
  const readPull = async (found) => {
    const data = await graphql(PULL, ofPull(found));
    if (!data?.repository?.pullRequest) throw new Error(`calmer: ${found.id} was not found`);
    return pullOf(data.repository.pullRequest);
  };
  const readStack = createStackRead({ graphql, mapEnum });
  const readQueue = createQueueRead({ graphql, mapEnum });
  const pullFor = createPullLookup({ graphql, mapEnum, identity });
  const openPullsOfMine = createOwnPulls({ graphql, identity });
  const mergeInto = createMerge({ transport });
  const readComments = createReadText({ graphql, rest: get, mapEnum, botLogin, writePermissions: tables.writePermissions });
  return {
    refUrl: createRefUrl(identity),
    async snapshot(ref, { pull = false, stack = false, loads = [] } = {}) {
      const found = target(ref);
      const read = await readSnapshot({ graphql, rest: get, ref: found, mapping: tables, severityMap, seen, now });
      const counted = await readLoads(graphql, found, loads);
      const base = Object.keys(counted).length === 0 ? read : { ...read, review: { ...read.review, loads: counted } };
      if (!pull && !stack) return base;
      return Object.freeze({ ...base, ...(pull ? { pull: await readPull(found) } : {}), ...(stack ? { stack: await readStack(found) } : {}) });
    },
    async requestReviews(ref, wanted) {
      const found = target(ref);
      const nodeId = ref?.nodeId ?? (await graphql(NODE_ID, ofPull(found))).repository?.pullRequest?.id;
      return requestReviews(graphql, text(nodeId, "the pull request node id"), wanted);
    },
    async reply(_ref, threadId, body) {
      const { body: answer } = await transport.graphql(REPLY, { input: { pullRequestReviewThreadId: text(threadId, "the thread id"), body: text(body, "the reply") } });
      const comment = answer.data.addPullRequestReviewThreadReply.comment;
      return { posted: true, id: comment.id, url: comment.url };
    },
    async resolveThread(_ref, threadId) {
      const { body: answer } = await transport.graphql(RESOLVE, { input: { threadId: text(threadId, "the thread id") } });
      if (answer.data.resolveReviewThread.thread.isResolved !== true) throw new Error("calmer: github did not resolve the thread");
      return { resolved: true };
    },
    async rerunChecks(ref, runIds) {
      const found = target(ref);
      const ids = [...new Set((Array.isArray(runIds) ? runIds : []).map((id) => (/^[0-9]+$/.test(String(id)) ? Number(id) : NaN)))];
      if (ids.length === 0 || ids.some((id) => !whole(id))) throw new TypeError("calmer: rerunChecks needs a list of workflow run ids, each a whole number");
      for (const id of ids) await transport.rest("POST", `repos/${found.owner}/${found.repo}/actions/runs/${id}/rerun-failed-jobs`);
      return { rerun: true, runs: ids };
    },
    async checks(ref) {
      const found = target(ref);
      const data = await graphql(CHECKS, ofPull(found));
      if (!data?.repository?.pullRequest) throw new Error(`calmer: ${found.id} was not found`);
      const rollup = data.repository.pullRequest.commits.nodes[0]?.commit?.statusCheckRollup ?? null;
      if (rollup === null) return [];
      if (rollup.contexts.pageInfo.hasNextPage === true) throw new Error("calmer: this pull request has more checks than one read can hold");
      return rollup.contexts.nodes.map((node) => {
        const id = runIdOf(node);
        return { id, runId: id === null ? null : Number(id), ...checkOf(flat(node)) };
      });
    },
    merge: async (ref, options) => mergeInto(target(ref), options),
    queue: async (ref) => readQueue(target(ref)),
    readText: async (ref, options) => readComments(target(ref), options),
    pullFor,
    openPullsOfMine,
  };
}
