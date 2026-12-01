import { BRANCH_PREFIX, PIN_PREFIX, refWrites } from "./ref-writes.mjs";

const REASONS = {
  leased: "Changing this branch is blocked: the branch has no saved copy of its latest commit, so the commit could be lost. Run calmer cleanup: it saves the commit first and then deletes the branch.",
  pins: "Removing or moving a saved copy of a branch is blocked: saved copies are the way back to deleted work, so an agent may add them but never change them. If you really want it, run the same command yourself in a terminal.",
  unreadable: "a word of this command is built by the shell, so Calmer cannot check it: write the word out, or put it in single quotes",
  stdin: "Let this command write the branch references listed in its input? Calmer cannot read that input before the command runs, so it cannot tell whether a branch with unsaved work is overwritten or deleted. Continue?",
  facts: "Change this branch? Calmer could not check whether it has work that is saved nowhere else. Continue?",
};

const finding = (decision, rule, text) => ({ decision, rule, reason: `${rule}: ${text}` });
const strictest = (findings) => findings.find((entry) => entry.decision === "deny") ?? findings[0] ?? null;
const gitCommands = (unit) => (unit.call?.segments ?? []).flatMap((segment) => segment.commands ?? []).filter((command) => command.tool === "git");
const dirsOf = (command) => command.global.dirs.map((word) => word.value);
const unknownRepository = (command) => command.global.dirs.some((word) => word.unreadable);
const isBranchRef = (ref) => ref !== null && ref.startsWith(BRANCH_PREFIX);

const isPinId = (id, tip) => id !== "" && !id.includes("/") && id.endsWith(`-${tip.slice(0, 7)}`);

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

function withFacts(context, command, rule, run) {
  try {
    return run(context.refs(dirsOf(command)));
  } catch {
    return finding("ask", rule, REASONS.facts);
  }
}

function judgeBranchWrite(command, context) {
  const plan = refWrites(command);
  const branchWrites = plan.writes.filter((entry) => entry.ref === null || isBranchRef(entry.ref));
  if (branchWrites.length === 0 && !plan.allBranches) return null;
  if (unknownRepository(command) || branchWrites.some((entry) => entry.ref === null)) return finding("deny", "leased-ref-write", REASONS.unreadable);
  return withFacts(context, command, "leased-ref-write", (facts) => (loses(facts, plan) ? finding("deny", "leased-ref-write", REASONS.leased) : null));
}

function judgePinWrite(command, context) {
  const pinWrites = refWrites(command).writes.filter((entry) => entry.ref !== null && entry.ref.startsWith(PIN_PREFIX));
  if (pinWrites.length === 0) return null;
  return withFacts(context, command, "leased-ref-pins", (facts) => (pinWrites.some((entry) => facts.exists(entry.ref)) ? finding("deny", "leased-ref-pins", REASONS.pins) : null));
}

const judgeStdin = (command) => (refWrites(command).stdin ? finding("ask", "update-ref-stdin", REASONS.stdin) : null);

const rowOver = (id, judge) => ({ id, match: (unit, context) => strictest(gitCommands(unit).map((command) => judge(command, context)).filter((entry) => entry !== null)) });

export const rows = [rowOver("leased-ref-write", judgeBranchWrite), rowOver("leased-ref-pins", judgePinWrite), rowOver("update-ref-stdin", judgeStdin)];
