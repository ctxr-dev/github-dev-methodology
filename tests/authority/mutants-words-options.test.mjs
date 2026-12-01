import { test } from "node:test";
import { CLIENTS, mutantSuite, swap } from "./lib/mutant-kit.mjs";

const rule = (text, name, decision, extra = {}) => ({ text, expect: (result) => result.decision === decision && result.rule === name, ...extra });
const denied = (text, name, extra = {}) => rule(text, name, "deny", extra);
const asks = (text, extra = {}) => ({ text, expect: (result) => result.decision === "ask", ...extra });
const passes = (text, extra = {}) => ({ text, expect: "allow", ...extra });
const notSkipChecks = (text) => ({ text, expect: (result) => !result.findings.some((entry) => entry.rule === "skip-checks") });

const everyClient = (text, name) => CLIENTS.map((client) => denied(text, name, { client }));

const cases = {
  C194: [
    rule("gh pr me$@rge 5", "lock-merge", "deny", { permissions: "never" }),
    rule("gh pr me$@rge 5", "lock-merge", "ask", { permissions: "ask" }),
    ...everyClient("git push -$@f origin feature", "force-push"),
    ...everyClient("git commit -$@n -m x", "skip-checks"),
    ...everyClient("git push origin feat*", "unreadable-word"),
    ...everyClient("git push origin {a,b}", "unreadable-word"),
    ...everyClient("git push origin \\main", "unreadable-word"),
    ...everyClient("git commit -m x \\other", "unreadable-word"),
    ...everyClient("gh pr review 5 --comment $B", "unreadable-word"),
    passes("gh pr view \"$N\""),
    passes("git log --format=%h"),
  ],
  C225: [
    denied("git rebase -m --no-verify", "skip-checks"),
    denied("git am -m --no-verify", "skip-checks"),
    denied("git pull -t --no-verify", "skip-checks"),
    denied("git rebase -im --no-verify", "skip-checks"),
    notSkipChecks("git commit -m --no-verify"),
    notSkipChecks('git commit -m "fix --no-verify"'),
    notSkipChecks('git merge -m "x --no-verify"'),
    notSkipChecks("git commit -t template.txt -m x"),
    notSkipChecks('gh pr comment 5 -b "ran git push --force"'),
    notSkipChecks('git commit -am "fix(core): handle null"'),
    notSkipChecks('git commit -sm "fix; retry"'),
    notSkipChecks("git commit -am --no-verify"),
    asks('git commit -am "fix(core): handle null"'),
    asks('git commit -sm "fix; retry"'),
    asks("git commit -am --no-verify"),
    denied("git commit -amm --no-verify", "skip-checks"),
    denied("git commit -aSm --no-verify", "skip-checks"),
    denied('git commit -an "x"', "skip-checks"),
    denied('git commit -nm "x"', "skip-checks"),
    denied("git push -fu origin feature", "force-push"),
  ],
};

const mutants = [
  { id: "M48", name: "the unreadable-word rule reads the words before the verb only", cases: ["C194"], edits: [swap("commands.mjs", "...unreadableWords([...global.words, ...args], read.options),", "...unreadableWords([...global.words], read.options),")] },
  { id: "M48", name: "the unreadable-word rule of git reads the verb only", cases: ["C194"], edits: [swap("commands.mjs", "...unreadableWords([...global.words, ...args], read.options),", "...unreadableWords(verbWord === null ? [] : [verbWord], read.options),")] },
  { id: "M48", name: "the unreadable-word rule of gh reads the path only", cases: ["C194"], edits: [swap("commands.mjs", "...unreadableWords(rest, read.options),\n  };\n}\n\nexport function readCalmerCommand", "...unreadableWords(pathWords, read.options),\n  };\n}\n\nexport function readCalmerCommand")] },
  { id: "M85", name: "a short option takes a value on every verb", cases: ["C225"], edits: [swap("options.mjs", 'const kind = letterKind(option?.value ?? "none", style, text[j + 1]);', 'const kind = letterKind(MESSAGE_SHORTS.has(letter) ? "required" : option?.value ?? "none", style, text[j + 1]);')] },
  { id: "M99", name: "the last letter of a cluster does not carry the next word", cases: ["C225"], edits: [swap("options.mjs", 'if (kind === "required" && i + 1 < words.length) return { value: words[i + 1].value, valueWord: words[i + 1], inline: false, valueFrom: words[i + 1].start };\n  return { value: null, valueWord: null, inline: false, valueFrom: null };\n}\n\nfunction letterKind', 'return { value: null, valueWord: null, inline: false, valueFrom: null };\n}\n\nfunction letterKind')] },
  { id: "M99", name: "a letter that is not the last takes the next word", cases: ["C225"], edits: [swap("options.mjs", 'if (rest !== "") {', "if (false) {")] },
  { id: "M99", name: "an optional letter of git takes no rest of the cluster", cases: ["C225"], edits: [swap("options.mjs", "  return declared;\n}", '  return declared === "optional" ? "none" : declared;\n}')] },
];

mutantSuite({ test, label: "words and options", cases, mutants });
