import { askOutcome } from "../core/authority/lock-matrix.mjs";
import { terminalReason } from "../core/authority/lock-reasons.mjs";

export const SHELL_TEXT_LIMIT = 65536;
export const CALL_PATH_LIMIT = 512;
const WITHOUT_A_CHECK = "run this call without a check";

const overShellLimit = (text) => text.length > 2 * SHELL_TEXT_LIMIT || (text.length > SHELL_TEXT_LIMIT && [...text].length > SHELL_TEXT_LIMIT);

export function exceedsLimits(call) {
  if (call.kind === "shell") return typeof call.text === "string" && overShellLimit(call.text);
  return call.paths.length > CALL_PATH_LIMIT;
}

export function limitAnswer(client, mode, rule, reason) {
  if (client === "codex") return { d: "deny", r: reason };
  if (client !== "claude") return { d: "ask", r: reason };
  return askOutcome("claude", { mode }) === "ask" ? { d: "ask", r: reason } : { d: "deny", r: terminalReason(rule, WITHOUT_A_CHECK, "mode") };
}
