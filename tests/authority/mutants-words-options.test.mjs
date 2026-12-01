import { test } from "node:test";
import { CLIENTS, mutantSuite, swap } from "./lib/mutant-kit.mjs";

const rule = (text, name, decision, extra = {}) => ({ text, expect: (result) => result.decision === decision && result.rule === name, ...extra });
const denied = (text, name, extra = {}) => rule(text, name, "deny", extra);
const asks = (text, extra = {}) => ({ text, expect: (result) => result.decision === "ask", ...extra });
const passes = (text, extra = {}) => ({ text, expect: "allow", ...extra });
const notSkipChecks = (text) => ({ text, expect: (result) => !result.findings.some((entry) => entry.rule === "skip-checks") });

const everyClient = (text, name) => CLIENTS.map((client) => denied(text, name, { client }));

const lockedBy = (text, name, permissions) => ({ text, permissions, expect: (result) => result.findings.some((entry) => entry.rule === name && entry.decision === (permissions === "never" ? "deny" : "ask")) });
const anyLock = (text, permissions) => ({ text, permissions, expect: (result) => result.decision === (permissions === "never" ? "deny" : "ask") });

const cases = {
  C211: [
    ...["ask", "never"].flatMap((permissions) => [
      lockedBy('gh pr review 5 "$F"', "lock-pr-review", permissions),
      lockedBy('git push "$FL" origin ' + 'ma' + 'in', "lock-push", permissions),
      lockedBy('git push origin "$B"', "lock-push", permissions),
      lockedBy('git commit "$O" -m x', "lock-commit", permissions),
      anyLock('gh pr "$M" 5', permissions),
      lockedBy('gh pr "$M" 5', "lock-merge", permissions),
    ]),
    passes('gh pr view "$N"'),
    ...["ask", "never"].map((permissions) => anyLock('git "$V" origin', permissions)),
    passes('git status "$D"'),
    passes('git log "$R"'),
    passes('git log "$R" --format=%h'),
    passes('gh pr view 5 --json "$FIELDS"'),
  ],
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
  { id: "M61", name: "a quoted variable never makes an option-gated row apply", cases: ["C211"], edits: [swap("gh-operations.mjs", "(command.quotedVariables?.length ?? 0) > 0;", "false;")] },
  { id: "M61", name: "a quoted variable in the verb position is a plain operand", cases: ["C211"], edits: [swap("commands.mjs", "if (word === null || !(word.unreadable || word.quotedVariable)) return [];", "if (word === null || !word.unreadable) return [];")] },
  { id: "M61", name: "a quoted variable verb of gh is not unreadable", cases: ["C211"], edits: [swap("commands.mjs", "    verbUnreadable: verbWord !== null && (verbWord.unreadable || verbWord.quotedVariable),\n    args: rest,", "    verbUnreadable: verbWord !== null && verbWord.unreadable,\n    args: rest,")] },
  { id: "M61", name: "a quoted variable verb of git is not unreadable", cases: ["C211"], edits: [swap("commands.mjs", "    verbUnreadable: verbWord !== null && (verbWord.unreadable || verbWord.quotedVariable),\n    builtin:", "    verbUnreadable: verbWord !== null && verbWord.unreadable,\n    builtin:")] },
  { id: "M48", name: "the unreadable-word rule reads the words before the verb only", cases: ["C194"], edits: [swap("commands.mjs", "...unreadableWords([...global.words, ...args], read.options),", "...unreadableWords([...global.words], read.options),")] },
  { id: "M48", name: "the unreadable-word rule of git reads the verb only", cases: ["C194"], edits: [swap("commands.mjs", "...unreadableWords([...global.words, ...args], read.options),", "...unreadableWords(verbWord === null ? [] : [verbWord], read.options),")] },
  { id: "M48", name: "the unreadable-word rule of gh reads the path only", cases: ["C194"], edits: [swap("commands.mjs", "...unreadableWords(rest, read.options),\n  };\n}\n\nexport function readCalmerCommand", "...unreadableWords(pathWords, read.options),\n  };\n}\n\nexport function readCalmerCommand")] },
  { id: "M85", name: "a short option takes a value on every verb", cases: ["C225"], edits: [swap("options.mjs", 'const kind = letterKind(option?.value ?? "none", style, text[j + 1]);', 'const kind = letterKind(MESSAGE_SHORTS.has(letter) ? "required" : option?.value ?? "none", style, text[j + 1]);')] },
  { id: "M99", name: "the last letter of a cluster does not carry the next word", cases: ["C225"], edits: [swap("options.mjs", 'if (kind === "required" && i + 1 < words.length) return { value: words[i + 1].value, valueWord: words[i + 1], inline: false, valueFrom: words[i + 1].start };\n  return { value: null, valueWord: null, inline: false, valueFrom: null };\n}\n\nfunction letterKind', 'return { value: null, valueWord: null, inline: false, valueFrom: null };\n}\n\nfunction letterKind')] },
  { id: "M99", name: "a letter that is not the last takes the next word", cases: ["C225"], edits: [swap("options.mjs", 'if (rest !== "") {', "if (false) {")] },
  { id: "M99", name: "an optional letter of git takes no rest of the cluster", cases: ["C225"], edits: [swap("options.mjs", "  return declared;\n}", '  return declared === "optional" ? "none" : declared;\n}')] },
];

mutantSuite({ test, label: "words and options", cases, mutants });
