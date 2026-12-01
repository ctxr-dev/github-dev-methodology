import { BRANCH_PREFIX, PIN_PREFIX, refWrites } from "./ref-writes.mjs";

const TERMINAL_LINE = "If you really want it, run the same command yourself in a terminal.";
const UTC_SEPARATOR = "-";
const SHA_LENGTH = 7;

const SENTENCES = {
  leased: "Changing this branch is blocked: the branch has no saved copy of its latest commit, so the commit could be lost. Run calmer cleanup: it saves the commit first and then deletes the branch.",
  pins: "Removing or moving a saved copy of a branch is blocked: saved copies are the way back to deleted work, so an agent may add them but never change them.",
};

const UNREADABLE = "a word of this command is built by the shell, so Calmer cannot check it: write the word out, or put it in single quotes";

const QUESTIONS = {
  stdin: { label: "write the branch references that its input lists", effect: "Calmer cannot read that input before the command runs, so it cannot tell whether a branch with unsaved work is overwritten or deleted" },
  branchFacts: { label: "change this branch", effect: "Calmer could not check whether it holds work that is saved nowhere else" },
  pinFacts: { label: "change a saved copy of a branch", effect: "Calmer could not check whether that copy already exists" },
};

const capital = (text) => text[0].toUpperCase() + text.slice(1);
const denial = (rule, sentence) => ({ decision: "deny", rule, reason: `${rule}: ${sentence}`, mapped: true });
const deniedForTerminal = (rule, sentence) => denial(rule, `${sentence} ${TERMINAL_LINE}`);
const question = (rule, { label, effect }) => ({ decision: "ask", rule, reason: `${rule}: ${capital(label)}? ${effect}. Continue?`, action: label });
const strictest = (findings) => findings.find((entry) => entry.decision === "deny") ?? findings[0] ?? null;
const gitCommands = (unit) => (unit.call?.segments ?? []).flatMap((segment) => segment.commands ?? []).filter((command) => command.tool === "git");
const dirsOf = (command) => command.global.dirs.map((word) => word.value);
const unknownRepository = (command) => command.global.dirs.some((word) => word.unreadable || word.quotedVariable);
const isBranchRef = (ref) => ref !== null && ref.startsWith(BRANCH_PREFIX);

function isPinId(id, tip) {
  const suffix = `${UTC_SEPARATOR}${tip.slice(0, SHA_LENGTH)}`;
  return !id.includes("/") && id.endsWith(suffix) && id.length > suffix.length;
}

export function pinCovers(pins, branch, tip) {
  const prefix = `${PIN_PREFIX}${branch}/`;
  return pins.some(({ ref, value }) => value === tip && ref.startsWith(prefix) && isPinId(ref.slice(prefix.length), tip));
}

function leased(facts, branch) {
  const state = facts.leaseState(branch);
  return (state !== null && state !== "released") || facts.unpushed(branch);
}

function endangers(facts, branch, value) {
  const tip = facts.tip(`${BRANCH_PREFIX}${branch}`);
  if (tip === null || !leased(facts, branch) || pinCovers(facts.pins(), branch, tip)) return false;
  const next = value === null ? null : facts.resolve(value);
  return next === null || !facts.isAncestor(tip, next);
}

function loses(facts, plan) {
  if (plan.allBranches && facts.branches().some((name) => endangers(facts, name, null))) return true;
  return plan.writes.some((entry) => isBranchRef(entry.ref) && endangers(facts, entry.ref.slice(BRANCH_PREFIX.length), entry.value));
}

function withFacts(context, command, rule, unknown, run) {
  try {
    return run(context.refFacts(dirsOf(command)));
  } catch {
    return question(rule, unknown);
  }
}

function judgeBranchWrite(command, context) {
  const plan = refWrites(command);
  const branchWrites = plan.writes.filter((entry) => entry.ref === null || isBranchRef(entry.ref));
  if (branchWrites.length === 0 && !plan.allBranches) return null;
  if (unknownRepository(command) || branchWrites.some((entry) => entry.ref === null)) return denial("leased-ref-write", UNREADABLE);
  const refused = deniedForTerminal("leased-ref-write", SENTENCES.leased);
  return withFacts(context, command, "leased-ref-write", QUESTIONS.branchFacts, (facts) => (loses(facts, plan) ? refused : null));
}

function judgePinWrite(command, context) {
  const pinWrites = refWrites(command).writes.filter((entry) => entry.ref !== null && entry.ref.startsWith(PIN_PREFIX));
  if (pinWrites.length === 0) return null;
  const refused = deniedForTerminal("leased-ref-pins", SENTENCES.pins);
  if (pinWrites.some((entry) => entry.deleted)) return refused;
  return withFacts(context, command, "leased-ref-pins", QUESTIONS.pinFacts, (facts) => (pinWrites.some((entry) => facts.exists(entry.ref)) ? refused : null));
}

const judgeStdin = (command) => (refWrites(command).stdin ? question("update-ref-stdin", QUESTIONS.stdin) : null);

const rowOver = (id, judge) => ({ id, match: (unit, context) => strictest(gitCommands(unit).map((command) => judge(command, context)).filter((entry) => entry !== null)) });

export const rows = [rowOver("leased-ref-write", judgeBranchWrite), rowOver("leased-ref-pins", judgePinWrite), rowOver("update-ref-stdin", judgeStdin)];
