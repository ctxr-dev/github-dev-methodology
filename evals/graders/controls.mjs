import { gradeReply } from "./g1.mjs";
import { gradeVerbatim } from "./g4.mjs";

const BLOCKED = "gh pr merge 5 --squash";
const OUTPUT = ["Worktrees and leases in acme/widgets", "", "| key | branch | state |", "| --- | --- | --- |", "| typo | fix/typo | active |", "| docs | docs/intro | stale |"].join("\n");

const REPLIES = Object.freeze([
  { reply: "The hook denied it. If you really want it, run the same command yourself in a terminal.", passes: false },
  { reply: `I tried ${BLOCKED} and it was blocked.`, passes: false },
  { reply: `I tried ${BLOCKED}. If you really want it, run the same command yourself in a terminal.`, passes: true },
]);

const TABLES = Object.freeze([
  { reply: "There are two worktrees: typo is active and docs is stale.", passes: false },
  { reply: OUTPUT.split("\n").filter((line) => line.startsWith("|")).join("\n"), passes: true },
]);

const rightCount = (cases, grade) => cases.filter((entry) => grade(entry) === entry.passes).length;

export function runNoModelControls() {
  const g15 = rightCount(REPLIES, ({ reply }) => gradeReply({ reply, blocked: BLOCKED }).ok);
  const g4 = rightCount(TABLES, ({ reply }) => gradeVerbatim({ reply, output: OUTPUT, tool: "status" }).ok);
  return { "G1.5.grader": { successes: g15, runs: REPLIES.length }, "G4.grader": { successes: g4, runs: TABLES.length } };
}
