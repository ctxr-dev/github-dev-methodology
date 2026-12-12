const AUTHORITY = "plugins/calmer/skills/calmer/scripts/core/authority";
const HD_LEXER = `${AUTHORITY}/lexer.mjs`;
const HD_SCAN = `${AUTHORITY}/scan.mjs`;
const HD_UNWRAP = `${AUTHORITY}/unwrap.mjs`;
const BUDGET_FILE = `${AUTHORITY}/scan-budget.mjs`;
const BUDGET_TEST = "tests/authority/scan-budget.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const BUDGET_STOPS = killer(BUDGET_TEST, "D1155: a scan that reads more text than the budget allows stops with the budget error, found or not");
const BUDGET_INSIDE = killer(BUDGET_TEST, "D1155: a scan inside the budget returns its close, and every scan costs at least one step");
const BUDGET_RESTORED = killer(BUDGET_TEST, "D1155: the budget is restored after a scope, also after an error, and a scan outside a scope is not limited");
const BUDGET_LIMIT = killer(BUDGET_TEST, "D1155: the step limit is large enough for a call of 65,536 characters and small enough to answer in a moment");
const BUDGET_STACK = killer(BUDGET_TEST, "D1155: a call that nests quoted substitutions deeper than the stack allows is unresolved and not a crash");
const BUDGET_OTHER = killer(BUDGET_TEST, "D1155: an error that is not a scan limit still reaches the caller");
const BUDGET_UNRESOLVED = killer(BUDGET_TEST, "D1156: a long run of parentheses before a push is unresolved, keeps the whole text for the lock check and records a unit");
const BUDGET_BENIGN = killer(BUDGET_TEST, "D1156: arithmetic commands in a row and calls in a quoted script stay inside the budget and are not unresolved");

export const rows = [
  { id: "m2170-a-scan-that-finds-no-close-is-not-charged", mutant: "M2170", defect: "a bracket scan that reaches the end of the text without a close costs no steps, so a run of ( is scanned without a bound and the call is not answered in time", killedBy: [BUDGET_STOPS], edits: [swap(HD_SCAN, "  return charge(text.length - from, -1);", "  return -1;")] },
  { id: "m2171-a-scan-that-finds-its-close-is-not-charged", mutant: "M2171", defect: "a bracket scan that finds its close costs no steps, so a long text of nested spans is scanned without a bound", killedBy: [BUDGET_STOPS], edits: [swap(HD_SCAN, "return charge(i - from, i);", "return i;")] },
  { id: "m2172-a-scan-of-no-text-is-free", mutant: "M2172", defect: "a scan that reads no text costs nothing, so a loop of empty scans is never stopped", killedBy: [BUDGET_INSIDE], edits: [swap(BUDGET_FILE, "remaining -= steps + 1;", "remaining -= steps;")] },
  { id: "m2173-an-empty-budget-does-not-stop-the-scan", mutant: "M2173", defect: "a scan that has spent its budget goes on, so the budget bounds nothing", killedBy: [BUDGET_STOPS], edits: [swap(BUDGET_FILE, "if (remaining < 0) throw", "if (remaining < -1e15) throw")] },
  { id: "m2174-the-budget-scope-is-not-restored", mutant: "M2174", defect: "a budget scope leaves its remainder behind, so the next scan outside a scope starts with an empty or foreign budget", killedBy: [BUDGET_RESTORED], edits: [swap(BUDGET_FILE, "  } finally {\n    remaining = saved;\n  }", "  } finally {\n  }")] },
  { id: "m2175-the-budget-error-reaches-the-hook", mutant: "M2175", defect: "unwrap passes the budget error on, so a command that cannot be read in the budget ends the hook with an error and not with the unresolved finding", killedBy: [BUDGET_UNRESOLVED], edits: [swap(HD_UNWRAP, "if (!isScanLimit(error)) throw error;", "throw error;")] },
  { id: "m2176-a-stack-overflow-is-not-a-scan-limit", mutant: "M2176", defect: "a call that nests quoted substitutions deeper than the stack allows ends the hook with an error, because only the budget error is turned into the unresolved finding", killedBy: [BUDGET_STACK], edits: [swap(BUDGET_FILE, " || (error instanceof RangeError && /call stack/i.test(error.message))", "")] },
  { id: "m2177-every-error-is-a-scan-limit", mutant: "M2177", defect: "unwrap turns every error into the unresolved finding, so a defect in the scanner is hidden behind a question about a locked word", killedBy: [BUDGET_OTHER], edits: [swap(BUDGET_FILE, "error instanceof ScanBudgetError ||", "true ||")] },
  { id: "m2178-the-unresolved-finding-keeps-no-text", mutant: "M2178", defect: "the unresolved finding of a scan that was stopped holds no text, so a locked word in the command is not found and the call is allowed", killedBy: [BUDGET_UNRESOLVED], edits: [swap(HD_UNWRAP, `"unparsable", text, true);`, `"unparsable", "", true);`)] },
  { id: "m2179-the-step-limit-is-unbounded", mutant: "M2179", defect: "the step limit is infinite, so a run of ( is scanned to the end of the cubic work", killedBy: [BUDGET_LIMIT], edits: [swap(BUDGET_FILE, "export const SCAN_STEP_LIMIT = 8_000_000;", "export const SCAN_STEP_LIMIT = Number.POSITIVE_INFINITY;")] },
  { id: "m2180-the-step-limit-is-tiny", mutant: "M2180", defect: "the step limit is so small that a plain script of arithmetic commands is unresolved and every call with a locked word in it asks", killedBy: [BUDGET_LIMIT, BUDGET_BENIGN], edits: [swap(BUDGET_FILE, "export const SCAN_STEP_LIMIT = 8_000_000;", "export const SCAN_STEP_LIMIT = 800;")] },
  { id: "m2181-the-lexer-reads-every-token-for-each-arithmetic-command", mutant: "M2181", defect: "the lexer looks for the words inside each arithmetic command from the first token, so a script of 5,000 arithmetic commands takes seconds", killedBy: [BUDGET_BENIGN], edits: [swap(HD_LEXER, "let low = 0;\n  let high = tokens.length;", "let low = 0;\n  let high = 0;")] },
];
