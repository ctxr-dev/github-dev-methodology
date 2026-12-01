import { readPath } from "./evaluate.mjs";

const SHELL_SUFFIX = ":shell";
const isPresent = (value) => value !== undefined && value !== null && value !== "";

export const payloadRow = (rows, client) => rows.find((row) => row.kind === "events" && row.client === client && Object.keys(row.events).length > 0);

export function missingKeys(rows, client, event, payload, { shell = false } = {}) {
  const events = payloadRow(rows, client)?.events ?? {};
  const required = [...(events[event] ?? []), ...(shell ? (events[`${event}${SHELL_SUFFIX}`] ?? []) : [])];
  return required.filter((path) => !isPresent(readPath(payload, path)));
}

export function payloadFinding(rows, client, event, payload, options = {}) {
  const row = payloadRow(rows, client);
  const missing = row === undefined ? [] : missingKeys(rows, client, event, payload, options);
  if (row === undefined || missing.length === 0) return { row, status: "ok" };
  const seen = payload !== null && typeof payload === "object" ? Object.keys(payload).sort().join(", ") : "nothing";
  return { row, status: "broken", cause: "changed", detail: `the ${event} message is missing: ${missing.join(", ")}`, output: `keys seen: ${seen}` };
}

export const DENIAL_REASON = "Calmer could not tell where or what this command would run, so it stopped the call. Run: calmer doctor";

export const payloadDenial = (finding) => (finding.status === "broken" ? { decision: "deny", reason: DENIAL_REASON } : null);
