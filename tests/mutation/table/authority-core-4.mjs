const AUTHORITY = "plugins/calmer/skills/calmer/scripts/core/authority";
const HD_UNWRAP = `${AUTHORITY}/unwrap.mjs`;
const BUDGET_FILE = `${AUTHORITY}/scan-budget.mjs`;
const BUDGET_TEST = "tests/authority/scan-budget.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const BUDGET_INSIDE = killer(BUDGET_TEST, "D1155: a scan inside the budget returns its close, and every scan costs at least one step");
const BUDGET_LIMIT = killer(BUDGET_TEST, "D1155: the step limit is large enough for a call of 65,536 characters and small enough to answer in a moment");
const BUDGET_OTHER = killer(BUDGET_TEST, "D1155: an error that is not a scan limit still reaches the caller");
const BUDGET_UNRESOLVED = killer(BUDGET_TEST, "D1156: a long run of parentheses before a push is unresolved, keeps the whole text for the lock check and records a unit");
const BUDGET_BENIGN = killer(BUDGET_TEST, "D1156: arithmetic commands in a row and calls in a quoted script stay inside the budget and are not unresolved");

export const rows = [
  { id: "m2172-a-scan-of-no-text-is-free", mutant: "M2172", defect: "a scan that reads no text costs nothing, so a loop of empty scans is never stopped", killedBy: [BUDGET_INSIDE], edits: [swap(BUDGET_FILE, "remaining -= steps + 1;", "remaining -= steps;")] },
  { id: "m2177-every-error-is-a-scan-limit", mutant: "M2177", defect: "unwrap turns every error into the unresolved finding, so a defect in the scanner is hidden behind a question about a locked word", killedBy: [BUDGET_OTHER], edits: [swap(BUDGET_FILE, "error instanceof ScanBudgetError ||", "true ||")] },
  { id: "m2178-the-unresolved-finding-keeps-no-text", mutant: "M2178", defect: "the unresolved finding of a scan that was stopped holds no text, so a locked word in the command is not found and the call is allowed", killedBy: [BUDGET_UNRESOLVED], edits: [swap(HD_UNWRAP, `"unparsable", text, true);`, `"unparsable", "", true);`)] },
  { id: "m2180-the-step-limit-is-tiny", mutant: "M2180", defect: "the step limit is so small that a plain script of arithmetic commands is unresolved and every call with a locked word in it asks", killedBy: [BUDGET_LIMIT, BUDGET_BENIGN], edits: [swap(BUDGET_FILE, "export const SCAN_STEP_LIMIT = 8_000_000;", "export const SCAN_STEP_LIMIT = 800;")] },
];
