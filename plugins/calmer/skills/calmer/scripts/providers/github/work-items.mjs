import { readFileSync } from "node:fs";
import { RequestFailed } from "../../core/request/errors.mjs";
import { claimIssue } from "./claims.mjs";
import { readIterationField, writeIterations } from "./iterations.mjs";
import { applyFixes, checkLabels } from "./labels.mjs";
import { addProjectItem, readProject, readProjectItem, setProjectField } from "./project-items.mjs";
import { syncPlan } from "./plan-sync.mjs";
import { treeFindings, upChain, validateIssues } from "./validate.mjs";

const DOCUMENTS = new URL("../../../assets/documents/work-items/", import.meta.url);
const cache = new Map();
const ALREADY = /already/i;
const VALUE_KEYS = ["tv", "nv", "dv", "ssv"];
const LABEL_PAGES = 50;
const MILESTONE_PAGES = 50;
const CREATED_PAGES = 50;
const CLOCK_SKEW_MS = 300_000;
export const MAX_COMMENTS = 500;

export function document(name) {
  if (!cache.has(name)) cache.set(name, readFileSync(new URL(`${name}.graphql`, DOCUMENTS), "utf8"));
  return cache.get(name);
}

export async function gql(transport, name, variables = {}) {
  return (await transport.graphql(document(name), variables)).body.data;
}

export async function allPages(transport, name, variables, pick, { limit = 100000 } = {}) {
  const nodes = [];
  let after = null;
  for (;;) {
    const page = pick(await gql(transport, name, { ...variables, after }));
    nodes.push(...page.nodes);
    if (!page.pageInfo.hasNextPage || nodes.length >= limit) return nodes;
    after = page.pageInfo.endCursor;
  }
}

export async function preflight(transport, { owner, repo }) {
  const labels = new Map();
  let first = null;
  let after = null;
  for (;;) {
    const data = await gql(transport, "preflight-repo", { owner, name: repo, after });
    first ??= data;
    for (const node of data.repository.labels.nodes) labels.set(node.name, node.id);
    if (!data.repository.labels.pageInfo.hasNextPage) break;
    after = data.repository.labels.pageInfo.endCursor;
  }
  const ownerKind = first.repository.owner.__typename === "Organization" ? "organization" : "user";
  const side = (await gql(transport, ownerKind === "organization" ? "preflight-org" : "preflight-user", { login: owner })).owner;
  const types = new Map((side?.issueTypes?.nodes ?? []).filter((type) => type.isEnabled !== false).map((type) => [type.name, type.id]));
  const fields = new Map((side?.issueFields?.nodes ?? []).map((field) => [field.name, field]));
  return { viewer: first.viewer.login, repositoryId: first.repository.id, ownerKind, types, fields, labels };
}

export const createIssue = async (transport, input) => (await gql(transport, "create-issue", { input })).createIssue.issue;

export async function addBlockedBy(transport, input) {
  try {
    await gql(transport, "add-blocked-by", { input });
    return { added: true };
  } catch (error) {
    if (error instanceof RequestFailed && ALREADY.test(error.message)) return { added: false };
    throw error;
  }
}

export function fieldValuesOf(issue) {
  const values = new Map();
  for (const node of issue.issueFieldValues?.nodes ?? []) {
    const name = node.field?.name;
    if (name === undefined) continue;
    if (node.msv !== undefined || node.options !== undefined) values.set(name, (node.options ?? []).map((option) => option.name).sort().join(","));
    else values.set(name, String(node[VALUE_KEYS.find((key) => node[key] !== undefined)] ?? ""));
  }
  return values;
}

export const kindOf = (issue) => {
  const named = issue.issueType?.name?.toLowerCase();
  if (named) return named;
  const label = (issue.labels?.nodes ?? []).map((node) => node.name).find((name) => name.startsWith("type:"));
  return label === undefined ? "feature" : label.slice("type:".length);
};

export const issueOf = (node) => ({
  number: node.number, id: node.id, url: node.url, title: node.title, state: node.state, body: node.body ?? "", kind: kindOf(node),
  typeName: node.issueType?.name ?? null, labels: (node.labels?.nodes ?? []).map((label) => label.name),
  author: { login: node.author?.login ?? null, association: node.authorAssociation ?? "NONE" }, parent: node.parent?.number ?? null,
  blockers: (node.blockedBy?.nodes ?? []).map((blocker) => ({ number: blocker.number, state: blocker.state })), updatedAt: node.updatedAt ?? null,
});

export async function readback(transport, { owner, repo, number }) {
  const node = (await gql(transport, "readback", { owner, name: repo, number })).repository?.issue;
  return node === null || node === undefined ? null : { ...issueOf(node), fields: fieldValuesOf(node) };
}

export async function readComments(transport, { owner, repo, number }) {
  if (!Number.isInteger(number) || number < 1) throw new TypeError("calmer: comments needs an issue number that is a whole number");
  const found = [];
  let after = null;
  for (;;) {
    const issue = (await gql(transport, "comments", { owner, name: repo, number, after })).repository?.issue;
    if (issue === null || issue === undefined) return [];
    found.push(...issue.comments.nodes.map((node) => ({ who: node.author?.login ?? "ghost", kind: node.author?.__typename === "Bot" ? "bot" : "human", id: node.author?.id ?? null, association: node.authorAssociation ?? "NONE", text: node.body ?? "" })));
    if (!issue.comments.pageInfo.hasNextPage) return found;
    if (found.length >= MAX_COMMENTS) throw new Error(`calmer: issue ${number} has more than ${MAX_COMMENTS} comments, which is more than one read holds`);
    after = issue.comments.pageInfo.endCursor;
  }
}

const markersOf = (planId, body, node) => {
  const marker = new RegExp(`<!-- plan=${planId}:([A-Za-z][A-Za-z0-9_-]{0,31}) -->`, "g");
  return [...String(body ?? "").matchAll(marker)].map((match) => ({ key: match[1], ...node }));
};

async function searchMarked(transport, { owner, repo, planId }) {
  const parts = [`repo:${owner}/${repo}`, "is:issue", `"plan=${planId}:"`, "in:body"];
  const nodes = await allPages(transport, "marked-issues", { query: parts.join(" ") }, (data) => data.search);
  return nodes.flatMap((node) => markersOf(planId, node.body, { id: node.id, number: node.number, url: node.url, author: node.author?.login ?? null }));
}

async function listMarkedBy(transport, { owner, repo, planId, since, creator }) {
  const start = new Date(Date.parse(since) - CLOCK_SKEW_MS).toISOString();
  const base = `repos/${owner}/${repo}/issues?creator=${encodeURIComponent(creator)}&since=${encodeURIComponent(start)}&state=all&per_page=100`;
  const hits = [];
  for (let page = 1; page <= CREATED_PAGES; page += 1) {
    const rows = (await transport.rest("GET", `${base}&page=${page}`)).body;
    for (const row of rows) if (row.pull_request === undefined) hits.push(...markersOf(planId, row.body, { id: row.node_id, number: row.number, url: row.html_url, author: row.user?.login ?? null }));
    if (rows.length < 100) return hits;
  }
  throw new Error(`calmer: more than ${CREATED_PAGES * 100} issues of ${creator} changed since ${since}, which is more than one listing holds`);
}

export const findMarked = (transport, options) => (options.creator === undefined ? searchMarked(transport, options) : listMarkedBy(transport, options));

export const listIssues = async (transport, { owner, repo, states = ["OPEN"], limit = 100000 }) => (await allPages(transport, "issues-page", { owner, name: repo, states }, (data) => data.repository.issues, { limit })).map(issueOf);

export async function listLabels(transport, { owner, repo }) {
  const labels = [];
  for (let page = 1; page <= LABEL_PAGES; page += 1) {
    const rows = (await transport.rest("GET", `repos/${owner}/${repo}/labels?per_page=100&page=${page}`)).body;
    labels.push(...rows.map((row) => ({ name: row.name, color: row.color ?? "", description: row.description ?? "" })));
    if (rows.length < 100) break;
  }
  return labels;
}

export async function ensureMilestone(transport, { owner, repo, title }) {
  const path = `repos/${owner}/${repo}/milestones`;
  for (let page = 1; page <= MILESTONE_PAGES; page += 1) {
    const rows = (await transport.rest("GET", `${path}?state=all&per_page=100&page=${page}`)).body;
    const found = rows.find((milestone) => milestone.title === title);
    if (found !== undefined) return found.node_id;
    if (rows.length < 100) break;
  }
  return (await transport.rest("POST", path, { body: { title } })).body.node_id;
}

export function withTools(store, planStore = store) {
  return Object.freeze({
    ...store,
    syncPlan: (options) => syncPlan({ store: planStore, ...options }),
    validateIssues,
    validateTree: treeFindings,
    validateUp: upChain,
    validateLabels: checkLabels,
    fixLabels: (fixes) => applyFixes(store, fixes),
  });
}

export function createWorkItems({ transport, identity, login = null }) {
  const scope = { owner: identity.owner, repo: identity.repo };
  const query = (name, variables) => gql(transport, name, variables);
  const claimKit = { query, rest: (method, path, options) => transport.rest(method, path, options), scope };
  const store = {
    get: (number) => readback(transport, { ...scope, number: Number(number) }),
    list: (options = {}) => listIssues(transport, { ...scope, ...options }),
    create: (input) => createIssue(transport, input),
    claim: async (number, options = {}) => claimIssue({ ...claimKit, login: login ?? (await preflight(transport, scope)).viewer }, { number: Number(number), ...options }),
    preflight: () => preflight(transport, scope),
    addBlockedBy: (input) => addBlockedBy(transport, input),
    readback: (number) => readback(transport, { ...scope, number }),
    comments: (number) => readComments(transport, { ...scope, number: Number(number) }),
    findMarked: (options) => findMarked(transport, { ...scope, ...options }),
    ensureMilestone: (title) => ensureMilestone(transport, { ...scope, title }),
    labels: () => listLabels(transport, scope),
    createLabel: (label) => transport.rest("POST", `repos/${scope.owner}/${scope.repo}/labels`, { body: label }),
    archiveLabel: (name, archived) => transport.rest("PATCH", `repos/${scope.owner}/${scope.repo}/labels/${encodeURIComponent(name)}`, { body: archived }),
    iterationField: (input) => readIterationField(query, input),
    updateIterations: (input) => writeIterations(query, input),
  };
  const projectTools = {
    project: (input) => readProject(query, input),
    projectItem: (input) => readProjectItem(query, { ...scope, ...input }),
    addToProject: (input) => addProjectItem(query, input),
    setProjectField: (input) => setProjectField(query, input),
  };
  return withTools(store, { ...store, ...projectTools });
}

export function createGithubIssues({ identity, transport, login = null }) {
  return Object.freeze({
    id: "github-issues",
    capabilities: Object.freeze(["work-items"]),
    workItems: createWorkItems({ transport, identity, login }),
    guardPatterns: () => [],
    probes: () => [],
    contracts: () => [],
  });
}

export const githubIssues = Object.freeze({
  id: "github-issues",
  trackerKinds: Object.freeze(["github"]),
  hostBound: false,
  hosts: Object.freeze([]),
  guardPatterns: () => [],
  create: (options) => createGithubIssues(options),
});
