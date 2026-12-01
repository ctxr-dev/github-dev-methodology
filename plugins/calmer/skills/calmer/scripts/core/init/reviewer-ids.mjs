import { noIdLine } from "../reviewers/people.mjs";
import { withReviewerIds } from "./reviewer-map.mjs";

const READ_TIMEOUT_MS = 120_000;
const DEFAULT_HOSTS = Object.freeze([undefined, "github.com", "local"]);
const NO_ID_ANSWERS = Object.freeze(["", "null"]);

function endpointOf({ kind, who }) {
  if (kind !== "team") return `users/${encodeURIComponent(who)}`;
  const [org, slug] = who.split("/");
  return `orgs/${encodeURIComponent(org)}/teams/${encodeURIComponent(slug)}`;
}

function readNodeId(env, reviewer) {
  const host = env.identity?.host;
  const hostArgs = DEFAULT_HOSTS.includes(host) ? [] : ["--hostname", host];
  try {
    const result = env.exec.run("gh", ["api", ...hostArgs, endpointOf(reviewer), "--jq", ".node_id"], { cwd: env.cwd, timeout: READ_TIMEOUT_MS });
    const id = result.status === 0 ? String(result.stdout).trim() : "";
    return NO_ID_ANSWERS.includes(id) ? null : id;
  } catch {
    return null;
  }
}

export function identify(env, plan) {
  if (plan.lookups.length === 0) return { writes: plan.writes, notes: [] };
  const ids = new Map();
  for (const lookup of plan.lookups) {
    const id = readNodeId(env, lookup);
    if (id !== null) ids.set(lookup.name, id);
  }
  return { writes: withReviewerIds(plan.writes, plan.lookups, ids), notes: plan.lookups.filter(({ name }) => !ids.has(name)).map(({ name }) => noIdLine(name)) };
}
