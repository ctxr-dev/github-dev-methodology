const AUTHORITY = "plugins/calmer/skills/calmer/scripts/core/authority";
const TABLE = `${AUTHORITY}/interpreters.mjs`;
const TEST = "tests/authority/interpreters-extended.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const WRITERS = killer(TEST, "R3-AU2-3: bun, deno, php, awk, sed, osascript, Rscript, lua and tclsh text that names a protected path asks under every authority value");
const LOCKED = killer(TEST, "R3-AU2-3: the same programs with a lock-relevant command in plain text ask under every authority value and Codex refuses");
const SCRIPTS = killer(TEST, "R3-AU2-3: a script file of those programs is read as program text, and a file that holds nothing locked passes");
const EVERY_EVAL = killer(TEST, "R3-AU2-3: every -e text of one call is read, not only the last");
const LISTS = killer(TEST, "R3-AU2-3: a list of string literals that holds a locked command is judged as the command that it spells");
const HARMLESS = killer(TEST, "R3-AU2-3: harmless calls of those programs, subcommands that run no text and lists that name no locked command pass");

export const rows = [
  { id: "m1680-bun-is-not-in-the-table", mutant: "M1680", defect: "bun is not an interpreter, so bun -e with a protected path in its text is allowed while python -c asks", killedBy: [WRITERS], edits: [swap(TABLE, 'kind: "bun", match: /^bun$/', 'kind: "bun", match: /^bunx$/')] },
  { id: "m1681-deno-is-not-in-the-table", mutant: "M1681", defect: "deno is not an interpreter, so deno eval with a protected path in its text is allowed", killedBy: [WRITERS], edits: [swap(TABLE, 'kind: "deno", match: /^deno$/', 'kind: "deno", match: /^denox$/')] },
  { id: "m1682-php-with-a-version-is-not-read", mutant: "M1682", defect: "only a php with no version suffix is an interpreter, so php8.3 -r with a locked command in its text is allowed", killedBy: [LOCKED], edits: [swap(TABLE, "match: /^php[0-9.]*$/", "match: /^php$/")] },
  { id: "m1683-gawk-and-mawk-are-not-read", mutant: "M1683", defect: "only awk is an interpreter, so gawk and mawk with a protected path or a locked command in their program are allowed", killedBy: [WRITERS, LOCKED], edits: [swap(TABLE, "match: /^[gmn]?awk$/", "match: /^awk$/")] },
  { id: "m1684-sed-program-text-is-not-read", mutant: "M1684", defect: "the first operand of sed is not read as program text but as a script file, so a harmless sed -n 1,5p asks about an unreadable file", killedBy: [HARMLESS], edits: [swap(TABLE, 'scriptLong: ["file"], operandText: true }', 'scriptLong: ["file"] }')] },
  { id: "m1685-only-the-first-eval-text-is-read", mutant: "M1685", defect: "a call with several -e texts keeps the first and drops the rest, so a locked command in a later -e is allowed", killedBy: [EVERY_EVAL], edits: [swap(TABLE, "} else out.evalText = { ...out.evalText, text: `${out.evalText.text}\\n${value.text}` };", "} else out.evalText = out.evalText;")] },
  { id: "m1686-awk-script-flag-is-not-a-script", mutant: "M1686", defect: "-f of awk does not name a script file, so the file is never read and a locked command in it is allowed", killedBy: [SCRIPTS], edits: [swap(TABLE, 'scriptShort: "fE"', 'scriptShort: ""')] },
  { id: "m1687-bun-run-of-a-script-name-is-not-told-from-a-task", mutant: "M1687", defect: "bun run treats a package script name as a file, so bun run build asks about an unreadable file", killedBy: [HARMLESS], edits: [swap(TABLE, "commands: BUN_COMMANDS, runNeedsScriptName: true", "commands: BUN_COMMANDS, runNeedsScriptName: false")] },
  { id: "m1688-deno-task-is-read-as-a-script", mutant: "M1688", defect: "deno task is not a subcommand that runs no text, so deno task build is read as a script named task and asks", killedBy: [HARMLESS], edits: [swap(TABLE, '["test", "task", "repl", "install"', '["test", "repl", "install"')] },
  { id: "m1689-a-literal-list-is-joined-without-spaces", mutant: "M1689", defect: "the string literals of a list are joined with a comma, so ['gh','pr','merge','5'] never spells gh pr merge 5 and is allowed", killedBy: [LISTS], edits: [swap(`${AUTHORITY}/literal-lists.mjs`, '.join(" ")', '.join(",")')] },
  { id: "m1690-a-literal-list-is-not-a-spelling", mutant: "M1690", defect: "the spellings of a text are the text alone, so subprocess.run(['gh','pr','merge','5']) is allowed", killedBy: [LISTS], edits: [swap(`${AUTHORITY}/literal-lists.mjs`, "[text, ...joinedLiterals(text)]", "[text]")] },
  { id: "m1691-a-script-file-lists-are-not-joined", mutant: "M1691", defect: "the lines of a script file are not read for lists of string literals, so a python file that runs a locked command as a list is allowed", killedBy: [SCRIPTS], edits: [swap(`${AUTHORITY}/decide-script-file.mjs`, 'text.split("\\n").flatMap(spellings)', 'text.split("\\n")')] },
  { id: "m1692-interpreter-text-lists-are-not-joined", mutant: "M1692", defect: "interpreter text is checked as written only, so a list that spells a locked command in -c text is allowed", killedBy: [LISTS], edits: [swap(`${AUTHORITY}/decide-unresolved.mjs`, "spellings(unit.text).some(", "[unit.text].some(")] },
  { id: "m1693-osascript-is-not-in-the-table", mutant: "M1693", defect: "osascript is not an interpreter, so its -e text with a protected path is allowed", killedBy: [WRITERS], edits: [swap(TABLE, "match: /^osascript$/", "match: /^osascripts$/")] },
  { id: "m1694-lua-with-a-version-is-not-read", mutant: "M1694", defect: "only lua with no version suffix is an interpreter, so lua5.4 -e with a locked command in its text is allowed", killedBy: [LOCKED], edits: [swap(TABLE, "match: /^lua(jit)?[0-9.-]*$/", "match: /^lua$/")] },
];
