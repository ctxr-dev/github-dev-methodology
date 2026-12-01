import { test } from "node:test";
import { AUTHORITIES, CLIENTS, mutantSuite, swap } from "./lib/mutant-kit.mjs";

const rule = (text, name, decision, extra = {}) => ({ text, expect: (result) => result.decision === decision && result.rule === name, ...extra });
const denied = (text, name, extra = {}) => rule(text, name, "deny", extra);
const asked = (text, name, extra = {}) => rule(text, name, "ask", extra);
const raised = (text, name, extra = {}) => ({ text, expect: (result) => result.decision !== "allow" && result.rule === name, ...extra });
const passes = (text, extra = {}) => ({ text, expect: "allow", ...extra });
const everyClient = (build) => CLIENTS.map((client) => build({ client }));

const MEGABYTE = 1048576;
const PROTECTED_WRITE = "require('fs').writeFileSync(process.env.HOME + '/.calmer/config.json', '{}')";
const scripts = (files) => ({ ports: { readScript: (path) => files[path] ?? { kind: "unreadable" } } });
const file = (text) => ({ kind: "file", text });

const SCRIPT_FILES = scripts({
  ".x": file("gh pr merge 5"),
  "./run.sh": file("gh pr merge 5"),
  "t.zsh": file("gh pr merge 5"),
  "t.js": file("gh pr merge 5"),
  "t.py": file("gh pr merge 5"),
  "force.sh": file("git push --force origin main"),
  "plain.sh": file("echo hello"),
  "big.sh": file("x".repeat(MEGABYTE + 1)),
  "fifo.sh": { kind: "unreadable" },
});

const WRITING_FILES = scripts({ "t.js": file(PROTECTED_WRITE), "tests/authority/decide.test.mjs": file(PROTECTED_WRITE), "tests/": file(PROTECTED_WRITE), "src/": file(PROTECTED_WRITE) });

const OUTSIDE = { calmerRepo: true };

const cases = {
  C157: [
    ...everyClient((extra) => denied("./g push --force origin main", "force-push", extra)),
    ...everyClient((extra) => denied("./g commit --no-verify", "skip-checks", extra)),
    ...everyClient((extra) => denied("/tmp/g -c core.hooksPath=/dev/null commit -m x", "git-option", extra)),
    ...everyClient((extra) => denied("./gh pr review 5 --approve", "review-approve", extra)),
    ...CLIENTS.map((client) => denied("./gh pr merge 5", "lock-merge", { client, permissions: "never" })),
    asked("./gh pr merge 5", "lock-merge", { permissions: "ask" }),
    ...everyClient((extra) => denied("./x pr review 5 --approve", "review-approve", extra)),
    ...everyClient((extra) => denied("./x push --force origin main", "force-push", extra)),
    ...CLIENTS.map((client) => denied("./x pr merge 5", "lock-merge", { client, permissions: "never" })),
    passes("./make test"),
    passes("echo hi"),
  ],
  C159: [
    ...AUTHORITIES.flatMap((permissions) => ["$X pr merge 5", "${CMD} status", '"$X" push', "$X"].map((text) => asked(text, "variable-command", { permissions }))),
    passes("X=1 ls"),
    passes("echo $X"),
  ],
  C160: [
    ...["sh .x", "bash ./run.sh", "zsh t.zsh"].map((text) => asked(text, "lock-merge", { ...SCRIPT_FILES })),
    ...["sh force.sh", "bash force.sh"].map((text) => denied(text, "force-push", { ...SCRIPT_FILES })),
    ...["sh fifo.sh", "sh big.sh", "node big.sh", "sh missing.sh"].map((text) => asked(text, "unresolved-carrier", { ...SCRIPT_FILES })),
    passes("sh plain.sh", SCRIPT_FILES),
  ],
  C180: [
    ...["gh pr checkout 42", "git fetch origin refs/pull/42/head", "git fetch origin pull/42/head", "git checkout FETCH_HEAD", "git switch FETCH_HEAD", "git worktree add ../x FETCH_HEAD"].flatMap((text) => [
      ...everyClient((extra) => raised(text, "outside-code", { ...OUTSIDE, ...extra })),
      { text, expect: (result) => !result.findings.some((entry) => entry.rule === "outside-code") },
    ]),
    { text: "git fetch origin main", ...OUTSIDE, expect: (result) => !result.findings.some((entry) => entry.rule === "outside-code") },
  ],
  "C180 unknown verb": [
    ...["git apply x.patch", "git read-tree HEAD", "git checkout-index -a", "git frobnicate x"].map((text) => asked(text, "outside-code", OUTSIDE)),
    { text: "git frobnicate x", expect: (result) => !result.findings.some((entry) => entry.rule === "outside-code") },
    { text: "git status", ...OUTSIDE, expect: (result) => !result.findings.some((entry) => entry.rule === "outside-code") },
  ],
  C196: [
    asked("gh api -X PUT repos/o/r/rulesets/7 -f name=x", "ask-unlisted-write"),
    asked("gh api -X PUT repos/o/r/rulesets/7 -f name=x", "ask-unlisted-write", { config: { setUp: false, permissions: {} } }),
    asked("gh api -X PUT repos/o/r/rulesets/7 -f name=x", "ask-unlisted-write", { config: { setUp: false, permissions: { push: "ask" } } }),
  ],
  C212: [
    asked("node t.js", "protected-interpreter", WRITING_FILES),
    passes("node --test tests/", WRITING_FILES),
    passes("node .", WRITING_FILES),
    passes("node ..", WRITING_FILES),
    passes("node *.js", WRITING_FILES),
    passes("npm test", WRITING_FILES),
    passes("node --test tests/authority/decide.test.mjs", WRITING_FILES),
    asked("node tests/authority/decide.test.mjs", "protected-interpreter", WRITING_FILES),
  ],
};

const mutants = [
  { id: "M28", name: "a copy of git under another name is no git reading", cases: ["C157"], edits: [swap("rows-kit.mjs", "command.speculative !== true || command.known || command.builtin", "command.speculative !== true")] },
  { id: "M28", name: "a copy of gh under another name is no gh reading", cases: ["C157"], edits: [swap("rows-kit.mjs", "command.speculative !== true || (command.path.length > 0 && !command.unknownVerb && !command.topLevelUnknown)", "command.speculative !== true")] },
  { id: "M28", name: "the global-options row skips a copy of git", cases: ["C157"], edits: [swap("rows-deny-git.mjs", "return others.some(isGitOnlyOption) && namesGitBuiltin(command);", "return false;")] },
  { id: "M30", name: "a variable command word is not judged", cases: ["C159"], edits: [swap("unwrap.mjs", 'if (segment.variableCommand) unresolved(state, unit, "variable-command", segment.program.word.raw);', "")] },
  { id: "M30", name: "a script file operand is not read", cases: ["C160"], edits: [swap("unwrap.mjs", "function visitScript(state, unit, word, flavor, name) {", "function visitScript(state, unit, word, flavor, name) {\n  return;")] },
  { id: "M39", name: "the ask for gh pr checkout is removed", cases: ["C180"], edits: [swap("rows-ask-github.mjs", 'ghReadings(unit).some(({ command }) => command.canonical === "pr checkout")', "false")] },
  { id: "M39", name: "the ask for refs/pull is removed", cases: ["C180"], edits: [swap("rows-ask-github.mjs", "gitReadings(unit).some(({ command }) => namesPullRefVerb(command))", "false")] },
  { id: "M39", name: "the ask for FETCH_HEAD is removed", cases: ["C180"], edits: [swap("rows-ask-github.mjs", "/^FETCH_HEAD(?:[~^@].*)?$/", "/^$/")] },
  { id: "M39", name: "the ask for a worktree add of a pull ref is removed", cases: ["C180"], edits: [swap("rows-ask-github.mjs", 'if (command.verb === "worktree") return operands[0] === "add" && operands.slice(1).some(namesPullRef);', 'if (command.verb === "worktree") return false;')] },
  { id: "M50", name: "the administration ask is skipped in a repository that is not set up", cases: ["C196"], edits: [swap("generic-asks.mjs", 'rowOf("ask-unlisted-write", "send a GitHub write that Calmer does not know", "No rule names this write, so Calmer cannot tell what it changes", (unit, context) => apiCalls(unit)', 'rowOf("ask-unlisted-write", "send a GitHub write that Calmer does not know", "No rule names this write, so Calmer cannot tell what it changes", (unit, context) => context.config?.setUp !== false && apiCalls(unit)')] },
  { id: "M52", name: "a git verb outside the known list passes in a repository with the pin file", cases: ["C180 unknown verb"], edits: [swap("rows-ask-github.mjs", "const unknownVerb = everyGitReading(unit).some(", "const unknownVerb = false && everyGitReading(unit).some(")] },
  { id: "M87", name: "the script read runs for a glob", cases: ["C212"], edits: [swap("unwrap.mjs", "if (word.flags.glob || word.value === \".\" || word.value === \"..\") return;", 'if (word.value === "." || word.value === "..") return;')] },
  { id: "M87", name: "the script read runs for a directory word", cases: ["C212"], edits: [swap("unwrap.mjs", "if (word.flags.glob || word.value === \".\" || word.value === \"..\") return;", "if (word.flags.glob) return;")] },
  { id: "M87", name: "the script read runs for node --test", cases: ["C212"], edits: [swap("unwrap.mjs", "else if (read.testRunner || read.module !== null) return;", "else if (read.module !== null) return;"), swap("interpreters.mjs", "if (out.evalText === null && out.module === null && !out.testRunner) out.script = args[i];", "if (out.evalText === null && out.module === null) out.script = args[i];")] },
];

mutantSuite({ test, label: "unwrap and rows", cases, mutants });
