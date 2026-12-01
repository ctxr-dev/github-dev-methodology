import { REASON_MAX } from "../launcher-contract.mjs";
import { ASK_ACTIONS, ASK_SENTENCES, DENY_SENTENCES } from "./sentences.mjs";

export { REASON_MAX };

export const TERMINAL_LINE = "If you really want it, run the same command yourself in a terminal.";

function sentenceOf(table, rule) {
  const sentence = table[rule];
  if (sentence === undefined) throw new Error(`calmer: rule ${rule} has no slot sentence`);
  return sentence;
}

export const denyReason = (rule) => `${rule}: ${sentenceOf(DENY_SENTENCES, rule)} ${TERMINAL_LINE}`;
export const askReason = (rule) => `${rule}: ${sentenceOf(ASK_SENTENCES, rule)}`;

export const deny = (rule, extra = {}) => ({ decision: "deny", rule, reason: denyReason(rule), mapped: true, ...extra });
export const ask = (rule, extra = {}) => ({ decision: "ask", rule, reason: askReason(rule), action: sentenceOf(ASK_ACTIONS, rule), ...extra });
