import { createHash } from "node:crypto";
import { LOCKED } from "./labels.mjs";
import { listLabels } from "./work-items.mjs";

const METHODS = Object.freeze([["squash", "allow_squash_merge"], ["merge", "allow_merge_commit"], ["rebase", "allow_rebase_merge"]]);
const ISSUE_TYPES = "query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { issueTypes(first: 50) { nodes { name } } } }";
const NO_PLAN = "unknown";
const PERSON_OWNED = "not available (repo owned by a person, not an organization)";

const unique = (values) => [...new Set(values)].sort();

function watchedOf(facts) {
  return {
    mergeMethods: [...facts.mergeMethods].sort(),
    deleteBranchOnMerge: facts.deleteBranchOnMerge,
    autoMerge: facts.autoMerge,
    requiredChecks: [...facts.requiredChecks].sort(),
    issueTypes: [...facts.issueTypes].sort(),
    lockedLabels: [...facts.lockedLabels].sort(),
  };
}

export const fingerprintOf = (facts) => createHash("sha256").update(JSON.stringify(watchedOf(facts))).digest("hex");

const nodeIdOf = (repo) => (typeof repo.node_id === "string" && repo.node_id !== "" ? repo.node_id : null);

function approvalsOf(rules) {
  return Math.max(0, ...rules.filter((rule) => rule.type === "pull_request").map((rule) => Number(rule.parameters?.required_approving_review_count ?? 0)));
}

function checksOf(rules) {
  const required = rules.filter((rule) => rule.type === "required_status_checks").flatMap((rule) => rule.parameters?.required_status_checks ?? []);
  return unique(required.map((check) => String(check.context)));
}

async function bypassOf({ transport, base, rules }) {
  const ids = unique(rules.map((rule) => rule.ruleset_id).filter((id) => id !== undefined && id !== null));
  const seen = [];
  for (const id of ids) {
    const found = (await transport.rest("GET", `${base}/rulesets/${id}`)).body;
    if (typeof found?.current_user_can_bypass === "string") seen.push(found.current_user_can_bypass);
  }
  return unique(seen);
}

async function planOf({ transport, owner }) {
  try {
    const found = (await transport.rest("GET", `orgs/${owner}`)).body;
    return typeof found?.plan?.name === "string" ? found.plan.name : NO_PLAN;
  } catch {
    return NO_PLAN;
  }
}

async function queueOf({ transport, repo, rules, owner }) {
  if (rules.some((rule) => rule.type === "merge_queue")) return "available";
  if (repo.owner?.type !== "Organization") return PERSON_OWNED;
  if (repo.private !== true) return "available";
  const plan = await planOf({ transport, owner });
  return plan === "enterprise" ? "available" : `not available (private repo, plan: ${plan})`;
}

async function issueTypesOf(transport, identity) {
  const answer = await transport.graphql(ISSUE_TYPES, { owner: identity.owner, name: identity.repo });
  const nodes = answer.body?.data?.repository?.issueTypes?.nodes ?? [];
  return unique(nodes.map((node) => String(node.name)));
}

async function lockedLabelsOf(transport, identity) {
  const present = new Map((await listLabels(transport, identity)).map((label) => [label.name, label]));
  const kept = LOCKED.map(({ name }) => present.get(name)).filter((label) => label !== undefined);
  return { entries: kept.map((label) => `${label.name}|${label.color}|${label.description}`).sort(), total: LOCKED.length };
}

const RECENT_PULLS = 30;
const RECENT_REVIEWS = "query($query: String!, $first: Int!) { search(query: $query, type: ISSUE, first: $first) { nodes { __typename ... on PullRequest { author { login } reviews(first: 100) { nodes { author { login __typename } } } } } } }";

async function recentReviewersOf(transport, identity) {
  const variables = { query: `repo:${identity.owner}/${identity.repo} is:pr author:@me sort:created-desc`, first: RECENT_PULLS };
  const nodes = (await transport.graphql(RECENT_REVIEWS, variables)).body?.data?.search?.nodes ?? [];
  const counts = new Map();
  for (const pull of nodes.filter((node) => node.__typename === "PullRequest")) {
    const people = (pull.reviews?.nodes ?? []).map((entry) => entry.author).filter((who) => who?.__typename === "User" && who.login !== pull.author?.login);
    for (const login of new Set(people.map((who) => who.login))) counts.set(login, (counts.get(login) ?? 0) + 1);
  }
  return [...counts].map(([login, reviewed]) => ({ login, reviewed })).sort((left, right) => right.reviewed - left.reviewed || left.login.localeCompare(right.login));
}

export function createGovernance({ transport, identity }) {
  if (transport === undefined || transport === null) throw new Error("calmer: the governance reader needs a transport from the composition root");
  const base = `repos/${identity.owner}/${identity.repo}`;
  return Object.freeze({
    recentReviewers: async () => recentReviewersOf(transport, identity),
    read: async ({ branch } = {}) => {
      const repo = (await transport.rest("GET", base)).body;
      const target = branch ?? repo.default_branch;
      const rules = (await transport.rest("GET", `${base}/rules/branches/${encodeURIComponent(target)}`)).body;
      if (!Array.isArray(rules)) throw new Error(`calmer: GitHub gave no rule list for ${target}`);
      const labels = await lockedLabelsOf(transport, identity);
      const facts = {
        branch: target,
        mergeMethods: METHODS.filter(([, key]) => repo[key] === true).map(([name]) => name),
        autoMerge: repo.allow_auto_merge === true,
        deleteBranchOnMerge: repo.delete_branch_on_merge === true,
        requiredApprovals: approvalsOf(rules),
        requiredChecks: checksOf(rules),
        bypass: await bypassOf({ transport, base, rules }),
        queue: await queueOf({ transport, repo, rules, owner: identity.owner }),
        issueTypes: await issueTypesOf(transport, identity),
        lockedLabels: labels.entries,
        lockedLabelTotal: labels.total,
      };
      return Object.freeze({ ...facts, nodeId: nodeIdOf(repo), watched: watchedOf(facts), fingerprint: fingerprintOf(facts) });
    },
  });
}
