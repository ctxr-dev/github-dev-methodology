import { statSync } from "node:fs";
import { dirname } from "node:path";
import { stateFile } from "../paths.mjs";

export const FRESH_MS = 60_000;
export const RESULT_GAP_MS = 10 * 60_000;
export const CLIENT_IDLE_MS = 24 * 3_600_000;
export const FAILURE_WINDOW_MS = 48 * 3_600_000;
const SECONDS = /^\d{1,12}$/;

export function readStamp(ports, kind, client) {
  if (ports.home === null) return null;
  try {
    const text = String(ports.read(stateFile(ports.home, `${kind}.${client}`), "utf8")).trim();
    return SECONDS.test(text) ? Number(text) * 1000 : null;
  } catch {
    return null;
  }
}

export function stateWritable(ports) {
  try {
    const folder = dirname(stateFile(ports.home, "x"));
    return (statSync(folder).mode & 0o222) !== 0;
  } catch {
    return false;
  }
}

export function runningClient(ports) {
  const found = ports.ancestor;
  if (found === null) return null;
  if (found !== "unknown") return ports.clients.get(found) ?? null;
  return ports.client ?? [...ports.clients.values()].find((adapter) => adapter.detect(ports.env) === adapter.id) ?? null;
}

const newest = (values) => values.filter((value) => value !== null).reduce((top, value) => Math.max(top, value), -Infinity);

export function preCanary(ports, adapter, running = runningClient(ports)) {
  if (ports.home === null) return { state: "not-configured" };
  if (running?.id !== adapter.id) return { state: "not-checked" };
  const latest = newest([readStamp(ports, "hook-pre", adapter.id), readStamp(ports, "hook-doctor", adapter.id)]);
  if (Number.isFinite(latest) && Math.abs(ports.now - latest) <= FRESH_MS) return { state: "green", at: latest };
  if (!stateWritable(ports)) return { state: "read-only" };
  return { state: "red", at: Number.isFinite(latest) ? latest : null };
}

export function resultCanary(ports, adapter) {
  if (adapter.facts?.resultEvent === null || adapter.facts?.resultEvent === undefined) return { state: "no-result-hook" };
  if (ports.home === null) return { state: "not-configured" };
  const pre = readStamp(ports, "hook-pre", adapter.id);
  const post = readStamp(ports, "hook-post", adapter.id);
  const last = newest([pre, post, readStamp(ports, "hook-doctor", adapter.id)]);
  if (!Number.isFinite(last) || ports.now - last > CLIENT_IDLE_MS) return { state: "idle" };
  if (pre === null) return { state: "not-checked-yet" };
  if (post === null) return ports.now - pre > RESULT_GAP_MS ? { state: "red", pre, post } : { state: "not-checked-yet" };
  return pre - post > RESULT_GAP_MS ? { state: "red", pre, post } : { state: "green", pre, post };
}

export function lastFailure(ports, adapter) {
  const at = readStamp(ports, "hook-failed", adapter.id);
  return at !== null && ports.now - at <= FAILURE_WINDOW_MS ? at : null;
}

export function codexCanaryGreen(ports) {
  const codex = ports.clients.get("codex");
  if (codex === undefined) return false;
  const live = preCanary(ports, codex);
  if (live.state !== "not-checked") return live.state === "green";
  const latest = newest([readStamp(ports, "hook-pre", "codex"), readStamp(ports, "hook-doctor", "codex")]);
  return Number.isFinite(latest) && ports.now - latest <= CLIENT_IDLE_MS;
}
