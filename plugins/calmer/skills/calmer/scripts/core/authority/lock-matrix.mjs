import { ACTIONS, allowReason, askReason, neverReason, ruleOf, terminalReason } from "./lock-reasons.mjs";
import { scopeVerdict } from "./lock-scope.mjs";

const AUTO_MODES = new Set(["bypassPermissions", "acceptEdits"]);

export function askOutcome(client, cap = {}) {
  if (client === "codex") return "codex";
  if (client === "claude") return AUTO_MODES.has(cap.mode) ? "mode" : "ask";
  if (client === "omp") return cap.hasUI === true ? "ask" : "no-ui";
  throw new Error(`unknown client: ${client}`);
}

export function mapAsk({ rule, label, reason, client, cap, command = null }) {
  const outcome = askOutcome(client, cap);
  if (outcome === "ask") return { decision: "ask", reason };
  return { decision: "deny", reason: terminalReason(rule, label, outcome, command), mapped: true };
}

export const askMark = (result) => (result.mapped === true ? { fromAsk: true } : {});

export function decideLock({ action, authority, scopeFacts = null, client, cap = {}, question = null, command = null }) {
  const meta = ACTIONS[action];
  if (meta === undefined) throw new Error(`unknown lock action: ${action}`);
  const rule = ruleOf(action);
  if (authority === "never") return { decision: "deny", reason: neverReason(rule, meta) };
  if (authority !== "ask" && authority !== "scoped") throw new Error(`unknown authority value: ${authority}`);
  const verdict = authority === "scoped" ? scopeVerdict(action, scopeFacts) : { holds: false };
  if (verdict.holds) return { decision: "allow", reason: allowReason(rule, meta, verdict.evidence) };
  return mapAsk({ rule, label: meta.label, reason: question ?? askReason(rule, meta), client, cap, command });
}
