const AUTHORITY = "plugins/calmer/skills/calmer/scripts/core/authority";
const MATRIX = `${AUTHORITY}/lock-matrix.mjs`;
const JUDGE = `${AUTHORITY}/lock-judge.mjs`;
const GATE = `${AUTHORITY}/apply-gate.mjs`;
const ENGINE = `${AUTHORITY}/decide-engine.mjs`;
const SEVERITY = `${AUTHORITY}/severity.mjs`;

const TERMINAL_TEST = "tests/authority/terminal-ask.test.mjs";
const APPLY_TEST = "tests/authority/lock-apply.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const MATRIX_MARK = killer(TERMINAL_TEST, "the matrix marks the deny of an ask that the client cannot show, and no other answer");
const FINDING_MARK = killer(TERMINAL_TEST, "a lock finding says it came from an ask only when the client could not show that ask");
const VERDICT_MARK = killer(TERMINAL_TEST, "a verdict that denies only because the client cannot show its ask says so, on every such client");
const REAL_DENY = killer(TERMINAL_TEST, "a verdict with a deny that is not an ask never says it was asked, whatever the order of the findings");
const WORD_DENY = killer(TERMINAL_TEST, "a deny of a word that the shell builds is a real deny, though it carries the mapped marker");
const ROW_ASK = killer(TERMINAL_TEST, "an ask of any row that the engine turns into a deny says so, and a row deny beside it takes the mark away");
const APPLY_MARK = killer(APPLY_TEST, "an apply that the client cannot show as a question comes from an ask, and an apply that the gate refuses does not");

const MATRIX_DENY = 'return { decision: "deny", reason: terminalReason(rule, label, outcome, command), mapped: true };';
const NEVER_DENY = 'if (authority === "never") return { decision: "deny", reason: neverReason(rule, meta) };';
const LOCK_FINDING = "mapped: true, ...askMark(result), ...extra };";
const FIXED_FINDING = "mapped: true, ...askMark(result), action: fixed.label";
const ENGINE_DENY = 'return { ...finding, decision: "deny", reason, mapped: true, fromAsk: true };';
const ASK_RANK = "(SEVERITY.ask + SEVERITY.deny) / 2";
const VERDICT_MARKED = "return top.fromAsk === true ? { ...verdict, asked: true } : verdict;";

export const rows = [
  { id: "m270-matrix-deny-of-an-ask-is-not-marked", mutant: "M270", defect: "the deny that the matrix returns for an ask the client cannot show carries no mark, so no verdict can tell that the hook would have asked the owner", killedBy: [MATRIX_MARK, FINDING_MARK, VERDICT_MARK], edits: [swap(MATRIX, MATRIX_DENY, 'return { decision: "deny", reason: terminalReason(rule, label, outcome, command) };')] },
  { id: "m270-never-deny-is-marked-as-an-ask", mutant: "M270", defect: "the deny of a never lock carries the mark of an ask that the client cannot show, so a push that is locked for good looks like a push that only needs a yes", killedBy: [MATRIX_MARK, FINDING_MARK], edits: [swap(MATRIX, NEVER_DENY, 'if (authority === "never") return { decision: "deny", reason: neverReason(rule, meta), mapped: true };')] },
  { id: "m270-lock-finding-drops-the-ask-mark", mutant: "M270", defect: "a lock finding forgets that its deny came from an ask, so the verdict of a push on Codex never says that it was asked", killedBy: [FINDING_MARK, VERDICT_MARK], edits: [swap(JUDGE, LOCK_FINDING, "mapped: true, ...extra };")] },
  { id: "m270-stored-apply-drops-the-ask-mark", mutant: "M270", defect: "the finding of a stored apply forgets that its deny came from an ask, so the verdict of a cleanup, a send or a settings change on Codex never says that it was asked", killedBy: [APPLY_MARK], edits: [swap(GATE, FIXED_FINDING, "mapped: true, action: fixed.label")] },
  { id: "m270-engine-conversion-drops-the-ask-mark", mutant: "M270", defect: "the engine turns the ask of a row into a deny and forgets to say so, so the verdict of any row ask on a client that cannot ask looks like a real deny", killedBy: [ROW_ASK], edits: [swap(ENGINE, ENGINE_DENY, 'return { ...finding, decision: "deny", reason, mapped: true };')] },
  { id: "m270-deny-of-an-ask-ranks-as-a-real-deny", mutant: "M270", defect: "a deny that only came from an ask ranks as high as a real deny, so a lock row that holds both keeps the first one and loses a never lock behind it", killedBy: [REAL_DENY], edits: [swap(SEVERITY, ASK_RANK, "SEVERITY.deny")] },
  { id: "m270-every-deny-is-marked-as-asked", mutant: "M270", defect: "the verdict says it was asked for every deny, so a push that a never lock or an unreadable word refuses is sent to the secret check and then to the terminal", killedBy: [REAL_DENY, WORD_DENY], edits: [swap(ENGINE, VERDICT_MARKED, 'return top.decision === "deny" ? { ...verdict, asked: true } : verdict;')] },
  { id: "m270-verdict-never-says-it-was-asked", mutant: "M270", defect: "the verdict never says it was asked, so the hook skips the secret check of a push that Codex cannot show as a question", killedBy: [VERDICT_MARK, ROW_ASK], edits: [swap(ENGINE, VERDICT_MARKED, "return verdict;")] },
];
