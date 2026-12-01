import { test } from "node:test";
import { AUTHORITIES, CLIENTS, mutantSuite, swap } from "./lib/mutant-kit.mjs";

const isGrouped = (result) => result.decision === "deny" && result.rule === "one-simple-command";
const grouped = (text, extra = {}) => ({ text, expect: isGrouped, ...extra });
const judged = (text, decision, extra = {}) => ({ text, expect: (result) => result.decision === decision && result.rule !== "one-simple-command", ...extra });

const SUBJECTS = ["git push origin feature", "gh issue comment 5 -b hi", "gh pr merge 5", "calmer cleanup --apply x"];
const FORMS = [
  (s) => `${s}; ls`,
  (s) => `${s} && ls`,
  (s) => `ls || ${s}`,
  (s) => `ls | ${s}`,
  (s) => `${s} &`,
  (s) => `${s}\nls`,
  (s) => `${s} \\\nls`,
  (s) => `if true; then ${s}; fi`,
  (s) => `( ${s} )`,
  (s) => `{ ${s}; }`,
  (s) => `for i in 1; do ${s}; done`,
  (s) => `$(${s})`,
  (s) => `\`${s}\``,
];

const forms = SUBJECTS.flatMap((subject) => FORMS.map((form) => form(subject)));

const cases = {
  C102: CLIENTS.map((client) => grouped("git add . && git commit -m x && git push origin feature", { client })),
  C103: [
    ...CLIENTS.flatMap((client) => AUTHORITIES.flatMap((permissions) => forms.map((text) => grouped(text, { client, permissions })))),
    judged('git commit -m "fix; retry"', "ask"),
    judged('git commit -am "fix(core): handle null"', "ask"),
    judged('git commit -sm "fix; retry"', "ask"),
    judged('git commit -m "fix; retry"', "deny", { permissions: "never" }),
    judged("ls && git status", "allow"),
  ],
  C193: [
    grouped('echo "$(gh pr merge 5)"'),
    grouped('echo "`gh pr merge 5`"'),
    grouped('ls "${X:-$(git push --force origin main)}"'),
    judged("echo 'gh pr merge 5'", "allow"),
    judged("echo $'gh pr merge 5'", "allow"),
    judged('echo "gh pr merge 5"', "allow"),
    judged("git commit -m 'fix `x` and $(y) and ${z}'", "ask"),
    grouped('git commit -m "fix `x`"'),
    grouped('git commit -m "fix $(y)"'),
    grouped('git commit -m "fix ${z}"'),
  ],
  C210: [
    judged('git commit -m "fix(core): handle null"', "ask"),
    judged('git commit -m "fix; retry"', "ask"),
    judged('git commit --message="a (b)"', "ask"),
    judged('git commit -m"a (b)"', "ask"),
    judged('gh pr comment 5 -b "done (see below); thanks"', "ask"),
    judged('gh pr create -t "feat: x (y)" -b "text"', "ask"),
    grouped('git commit -m "a $(b)"'),
    grouped('git commit -m "a `b`"'),
    grouped('git commit -m "a ${X}"'),
    judged('git commit -m "release $V"', "ask"),
  ],
};

const MESSAGE_FLAG = "if (option.data) spans.push(option.span);";

const mutants = [
  { id: "M19", name: "the one-simple-command check is removed", cases: ["C102", "C103"], edits: [swap("decide-engine.mjs", "if (!holds || (formsOutsideHeredocs(unit.call).length === 0 && !heredocMessage)) continue;", "continue;")] },
  { id: "M19", name: "the check sees only &&", cases: ["C102", "C103"], edits: [swap("grouping.mjs", "return [...forms];", 'return [...forms].filter((form) => form === "&&");')] },
  { id: "M19", name: "the grouped call of a send or a lock is not held", cases: ["C103"], edits: [swap("decide-engine.mjs", "return { holds: hits.length > 0 || applies || sendSegments(unit, context).length > 0, commit:", "return { holds: hits.length > 0, commit:")] },
  { id: "M47", name: "the tokenizer blanks the text inside double quotes", cases: ["C193"], edits: [swap("grouping.mjs", '(part.kind === "single" || part.kind === "ansi") && part.to > part.from', '(part.kind === "single" || part.kind === "ansi" || part.kind === "double") && part.to > part.from')] },
  { id: "M63", name: "the values of the message flags are not blanked", cases: ["C210"], edits: [swap("grouping.mjs", MESSAGE_FLAG, "if (false) spans.push(option.span);")] },
  { id: "M63", name: "a message value that holds a live substitution is blanked", cases: ["C210"], edits: [swap("options.mjs", "const data = taken && isMessage(base.option) && !carrier.holdsLive && valueFrom !== null;", "const data = taken && isMessage(base.option) && valueFrom !== null;")] },
];

mutantSuite({ test, label: "grouping", cases, mutants });
