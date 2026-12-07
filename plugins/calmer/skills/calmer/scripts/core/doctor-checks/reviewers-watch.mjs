import { isActive } from "../config/activation.mjs";
import { readCurrentNodeId } from "../reviewers/node-id.mjs";
import { NO_ID_STEP, noIdLine } from "../reviewers/people.mjs";
import { layered } from "../registry/resolve.mjs";
import { rowsOf } from "../registry/rows.mjs";

const filled = (value) => typeof value === "string" && value.trim() !== "";
const isRepoLayer = (layer) => String(layer.scope).startsWith("repo");

function configuredReviewers({ registry, layersRead }) {
  const repo = layersRead.layers.find(isRepoLayer);
  if (!isActive(repo)) return {};
  return layered(layersRead.layers, rowsOf(registry).get("review.reviewers")).value ?? {};
}

export async function reviewerLine(name, entry, readCurrent) {
  const id = `reviewers.${name}`;
  if (!filled(entry?.id)) return { id, level: "fail", message: noIdLine(name) };
  const current = await readCurrent(entry);
  if (current.id === null) return { id, level: "warn", message: `reviewer "${name}" was not checked for a changed id: ${current.reason}` };
  if (current.id !== entry.id) return { id, level: "fail", message: `reviewer "${name}" has a changed id: ${entry.who} now belongs to another account (stored ${entry.id}, now ${current.id}), so the stored id no longer matches it: ${NO_ID_STEP}` };
  return { id, level: "ok", message: `reviewer "${name}" is matched by its id` };
}

export async function doctorChecks(ports) {
  if (ports.home === null) return [];
  const reviewers = Object.entries(configuredReviewers(ports)).filter(([, entry]) => entry !== null);
  if (reviewers.length === 0) return [];
  const readCurrent = (entry) => readCurrentNodeId({ transport: ports.transport }, entry);
  const lines = [];
  for (const [name, entry] of reviewers) lines.push(await reviewerLine(name, entry, readCurrent));
  return lines;
}
