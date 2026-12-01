import { REASON_MAX } from "../launcher-contract.mjs";

export { REASON_MAX };

export const TERMINAL_LINE = "If you really want it, run the same command yourself in a terminal.";

export const denyReason = (rule, sentence) => `${rule}: ${sentence} ${TERMINAL_LINE}`;
export const askReason = (rule, sentence) => `${rule}: ${sentence}`;

export const deny = (rule, sentence, extra = {}) => ({ decision: "deny", rule, reason: denyReason(rule, sentence), ...extra });
export const ask = (rule, sentence, extra = {}) => ({ decision: "ask", rule, reason: askReason(rule, sentence), ...extra });
