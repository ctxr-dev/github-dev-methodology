import { holdsProgramText } from "./interpreters.mjs";
import { TERMINAL_LINE, framed } from "./reason-text.mjs";
import { SCAN_STEP_LIMIT, isScanLimit, withScanBudget } from "./scan-budget.mjs";
import { spellings } from "./literal-lists.mjs";
import { holdsHiddenWord, holdsLockedToken } from "./raw-tokens.mjs";
import { holdsCouldBeLocked } from "./raw-wildcards.mjs";
import { holdsProtectedPath } from "./unreadable-paths.mjs";

const CARRIER = "this text comes from a place that cannot be read here: put it in a file and send the file, or ask the user";

export const askFinding = (rule, action, text, unit = null, extra = {}) => ({ decision: "ask", rule, reason: framed(rule, text), action, unit, ...extra });

const question = (rule, action, what, why, unit) => askFinding(rule, action, `${what}? ${why}. Continue?`, unit);

const unreadable = (entry) => question("unreadable-call", "run a command that Calmer cannot read", "Run this call", "Calmer cannot read all of it, and it holds a command that Calmer locks", entry.unit);

const holdsAnyLocked = (text, patterns) => holdsLockedToken(text, patterns) || holdsHiddenWord(text, patterns);

const holdsUnparsable = (text, context) => holdsCouldBeLocked(text, context.patterns) || holdsProtectedPath(text, context);

const holdsTooDeep = (text, context) => holdsAnyLocked(text, context.patterns) || holdsUnparsable(text, context);

const unread = (holds) => (entry, context) => (holds(String(entry.detail), context) ? [unreadable(entry)] : []);

const RULES = {
  "variable-command": (entry) => [question("variable-command", "run a command from a variable", "Run a command whose name comes from a variable", "Calmer cannot tell which command it is", entry.unit)],
  unparsable: unread(holdsUnparsable),
  "depth-exceeded": unread(holdsTooDeep),
  "unresolved-carrier": (entry) => [askFinding("unresolved-carrier", "send text from an unreadable place", `${CARRIER}.`, entry.unit, { codexReason: `unresolved-carrier: ${CARRIER}. ${TERMINAL_LINE}.` })],
  "unresolved-alias": (entry) => [question("unresolved-alias", "run an alias that Calmer cannot read", "Run a command that may be an alias", "Calmer cannot read the alias list, so it cannot tell what the command does", entry.unit)],
  "gh-extension": (entry) => [question("gh-extension", "run a gh extension", "Run a gh extension", "Calmer cannot read what an extension does", entry.unit)],
};

function findingsOf(entry, context) {
  try {
    return (RULES[entry.code] ?? (() => []))(entry, context);
  } catch (error) {
    if (isScanLimit(error)) return [unreadable(entry)];
    throw error;
  }
}

export const unresolvedFindings = (entries, context) => withScanBudget(SCAN_STEP_LIMIT, () => entries.flatMap((entry) => findingsOf(entry, context)));

export function interpreterFindings(unit, context) {
  const plain = holdsProgramText(unit);
  if (!plain || typeof unit.text !== "string" || !spellings(unit.text).some((text) => holdsLockedToken(text, context.patterns))) return [];
  return [question("interpreter-text", "run script text that Calmer cannot read", "Run this script text", "It holds a command that Calmer locks, and Calmer cannot read script text, so it asks instead of guessing", unit.id)];
}
