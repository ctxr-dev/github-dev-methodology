import { groupRows } from "./groups.mjs";
import { statusRow } from "./row.mjs";

const QUEUE_STATES = Object.freeze(["merged", "closed"]);
const NO_DETAIL = Object.freeze({ who: [], position: null });

export function withPullState(snapshot, pull) {
  if (QUEUE_STATES.includes(pull.state)) return { ...snapshot, queue: { position: 0, state: pull.state } };
  if (pull.state === "enqueued") return { ...snapshot, queue: { position: pull.position ?? snapshot.queue?.position ?? 0, state: "enqueued" } };
  return snapshot;
}

async function attempt(work, say, warnings) {
  try {
    return await work();
  } catch (error) {
    warnings.push(say(error.message));
    return null;
  }
}

const present = (service) => typeof service === "function";

async function verdictOf(entry, pull, services, warnings) {
  if (!present(services.snapshotOf) || !present(services.judge)) return null;
  const snapshot = await attempt(() => services.snapshotOf(pull), (why) => `${entry.key}: pull request ${pull.number} could not be read: ${why}`, warnings);
  if (snapshot === null) return null;
  const judged = withPullState(snapshot, pull);
  const holder = entry.lease.state === "released" ? null : entry.lease;
  const verdict = await attempt(() => services.judge(judged, holder, pull.ref), (why) => `${entry.key}: pull request ${pull.number} could not be judged: ${why}`, warnings);
  return verdict === null ? null : { verdict, position: judged.queue?.position ?? null };
}

async function ownedRow(repo, entry, services, warnings) {
  const base = { repo, key: entry.key, branch: entry.branch, path: entry.path, since: entry.lease.created_at };
  const lookup = () => services.pullFor(entry);
  const pull = present(services.pullFor) ? await attempt(lookup, (why) => `${entry.key}: the pull request of ${entry.branch} could not be looked up: ${why}`, warnings) : null;
  if (pull === null || pull === undefined) return entry.lease.state === "released" ? null : { row: statusRow(base), detail: NO_DETAIL };
  const judged = await verdictOf(entry, pull, services, warnings);
  const row = statusRow({ ...base, pr: pull.number, verdict: judged?.verdict ?? null });
  return { row, detail: { who: judged?.verdict.who ?? [], position: judged?.position ?? null } };
}

export async function buildStatus({ repo, owned, foreign, services }) {
  const warnings = [];
  const details = new Map();
  const rows = [];
  for (const entry of owned) {
    const built = await ownedRow(repo, entry, services, warnings);
    if (built === null) continue;
    rows.push(built.row);
    details.set(built.row, built.detail);
  }
  for (const tree of foreign) rows.push(statusRow({ repo, group: "foreign", branch: tree.branch ?? null, path: tree.path }));
  return { data: groupRows(rows), warnings, details };
}
