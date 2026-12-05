import { readCurrentNodeId } from "../reviewers/node-id.mjs";
import { noIdLine } from "../reviewers/people.mjs";
import { withReviewerIds } from "./reviewer-map.mjs";

function transportOf(env) {
  try {
    return env.transportOf();
  } catch {
    return null;
  }
}

export async function identify(env, plan) {
  if (plan.lookups.length === 0) return { writes: plan.writes, notes: [] };
  const transport = transportOf(env);
  const ids = new Map();
  for (const lookup of plan.lookups) {
    const { id } = await readCurrentNodeId({ transport }, lookup);
    if (id !== null) ids.set(lookup.name, id);
  }
  return { writes: withReviewerIds(plan.writes, plan.lookups, ids), notes: plan.lookups.filter(({ name }) => !ids.has(name)).map(({ name }) => noIdLine(name)) };
}
