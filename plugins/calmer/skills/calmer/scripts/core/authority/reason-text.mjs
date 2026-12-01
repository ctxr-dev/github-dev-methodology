import { REASON_MAX } from "../launcher-contract.mjs";

export { REASON_MAX };

export const TERMINAL_LINE = "If you really want it, run the same command yourself in a terminal";

const CLOSING = /(?:If you really want it, run the same command yourself in a terminal|Run the same command yourself in a terminal|Run `calmer [^`]+` yourself in a terminal)\.$/;
const CUT = "...";

export const capital = (text) => text[0].toUpperCase() + text.slice(1);

export const framed = (rule, text) => (text.startsWith(`${rule}: `) ? text : `${rule}: ${text}`);

export const denyReason = (rule, what, trigger) => `${rule}: ${what} is blocked: ${trigger}. ${TERMINAL_LINE}.`;

export function withClosing(reason) {
  if (CLOSING.test(reason)) return reason;
  return `${reason.replace(/[.!?]*$/, "")}. ${TERMINAL_LINE}.`;
}

export function capReason(reason, max = REASON_MAX) {
  if (reason.length <= max) return reason;
  const closing = CLOSING.exec(reason)?.[0] ?? "";
  if (closing === "") return `${reason.slice(0, max - CUT.length).trimEnd()}${CUT}`;
  const head = reason.slice(0, max - CUT.length - 1 - closing.length).trimEnd();
  return `${head}${CUT} ${closing}`;
}
