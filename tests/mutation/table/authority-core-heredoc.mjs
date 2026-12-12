const AUTHORITY = "plugins/calmer/skills/calmer/scripts/core/authority";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });
const HD_BODY = `${AUTHORITY}/heredoc-body.mjs`;
const HD_LEXER = `${AUTHORITY}/lexer.mjs`;
const HD_SCAN = `${AUTHORITY}/scan.mjs`;
const HD_WORDS = `${AUTHORITY}/words.mjs`;
const HD_UNWRAP = `${AUTHORITY}/unwrap.mjs`;
const HD_ENGINE = `${AUTHORITY}/decide-engine.mjs`;
const HD_HOOK_TEST = "tests/authority/hook-heredoc-bodies.test.mjs";
const HD_UNIT_TEST = "tests/authority/heredoc-bodies.test.mjs";
const HD_BODY_RUNS = killer(HD_HOOK_TEST, "a substitution in an unquoted heredoc body is judged as a command on every client");
const HD_BODY_LITERAL = killer(HD_HOOK_TEST, "a heredoc body that the shell does not expand stays literal on every client");
const HD_SHIFT = killer(HD_HOOK_TEST, "a shift in an arithmetic command is not a heredoc, so the next line is judged on every client");
const HD_ARITHMETIC_RUNS = killer(HD_HOOK_TEST, "a substitution in arithmetic is judged as a command on every client");
const HD_ONE_COMMAND = killer(HD_HOOK_TEST, "a heredoc body with grouping characters does not make a push more than one command");
const HD_UNIT_JOINED = killer(HD_UNIT_TEST, "an unquoted body joins a continued line before it compares the line with the delimiter");
const HD_UNIT_QUOTED = killer(HD_UNIT_TEST, "a quoted body takes no continuation, so a split delimiter does not end it");
const HD_UNIT_STRIP = killer(HD_UNIT_TEST, "a tab-stripping body ignores leading tabs on the delimiter line and a plain body does not");
const HD_UNIT_KINDS = killer(HD_UNIT_TEST, "every substitution kind in an unquoted body is recorded and none in a quoted one");
const HD_UNIT_APOSTROPHE = killer(HD_UNIT_TEST, "a single quote in a body is a plain character, so it hides no substitution");
const HD_UNIT_UNITS = killer(HD_UNIT_TEST, "a substitution in an unquoted body becomes a unit and one in a quoted body does not");
const HD_UNIT_PARAM = killer(HD_UNIT_TEST, "a substitution inside a parameter expansion of a word is recorded as a unit of its own");

export const rows = [
  { id: "m1650-an-unquoted-body-substitution-is-not-a-unit", mutant: "M1650", defect: "the substitutions that the lexer records for an unquoted heredoc body are never visited as units, so cat <<EOF with $(git push origin feat/x) in the body is allowed", killedBy: [HD_BODY_RUNS, HD_UNIT_UNITS], edits: [swap(HD_UNWRAP, "  for (const heredoc of call.heredocs) for (const sub of heredoc.subs) visitSub(state, unit, sub);\n", "")] },
  { id: "m1651-a-quoted-body-records-its-substitutions", mutant: "M1651", defect: "a heredoc with a quoted delimiter records the substitutions of its body too, so cat <<'EOF' with a push in the body is denied although the shell does not run it", killedBy: [HD_BODY_LITERAL, HD_UNIT_KINDS], edits: [swap(HD_LEXER, "subs: doc.quoted ? [] : bodySubstitutions(body)", "subs: bodySubstitutions(body)")] },
  { id: "m1652-a-live-body-leaves-no-grouping-form", mutant: "M1652", defect: "the forms of a live heredoc body are not added to the grouping forms, so a push in a body substitution is judged as a plain lock row and not as a call that is more than one simple command", killedBy: [HD_BODY_RUNS], edits: [swap(HD_ENGINE, ", ...bodyForms(call.heredocs)];", "];")] },
  { id: "m1653-the-bodies-are-not-blanked-for-the-grouping-scan", mutant: "M1653", defect: "the grouping scan reads the literal text of a heredoc body, so a push whose body holds $( and a list is denied as more than one command", killedBy: [HD_ONE_COMMAND], edits: [swap(HD_ENGINE, "groupingForms(blankBodies(call.blanked, call.heredocs), call.segments)", "groupingForms(call.blanked, call.segments)")] },
  { id: "m1654-an-unquoted-body-takes-no-continuation", mutant: "M1654", defect: "an unquoted heredoc body does not join a line that ends in a backslash, so a terminator split by a continuation never ends the body and the command after it is hidden", killedBy: [HD_UNIT_JOINED, HD_BODY_RUNS], edits: [swap(HD_BODY, "readLogicalLine(text, at, !doc.quoted)", "readLogicalLine(text, at, false)")] },
  { id: "m1655-a-quoted-body-takes-a-continuation", mutant: "M1655", defect: "a quoted heredoc body joins a line that ends in a backslash, so a terminator that the shell does not join ends the body early and the text after it is judged as commands", killedBy: [HD_UNIT_QUOTED, HD_BODY_LITERAL], edits: [swap(HD_BODY, "readLogicalLine(text, at, !doc.quoted)", "readLogicalLine(text, at, true)")] },
  { id: "m1656-tabs-before-the-terminator-are-kept", mutant: "M1656", defect: "a <<- heredoc compares the terminator line with its leading tabs, so an indented terminator never ends the body", killedBy: [HD_UNIT_STRIP], edits: [swap(HD_BODY, 'doc.strip ? read.line.replace(/^\\t+/, "") : read.line', "read.line")] },
  { id: "m1657-a-double-parenthesis-command-is-not-arithmetic", mutant: "M1657", defect: "a double parenthesis command is not read as arithmetic, so the << in (( x = 1 << 2 )) opens a heredoc and hides the line after it", killedBy: [HD_SHIFT], edits: [swap(HD_LEXER, 'if (c === "(") plainUntil = Math.max(plainUntil, arithmeticCommandEnd(text, i));', 'if (c === "(") plainUntil = plainUntil;')] },
  { id: "m1658-an-array-literal-is-not-plain", mutant: "M1658", defect: "the parentheses of a name=(...) array literal are not read as plain words, so the << in x=(1<<2) opens a heredoc and hides the line after it", killedBy: [HD_SHIFT], edits: [swap(HD_LEXER, 'if (text[i] === "(" && ASSIGNMENT_TARGET.test(done.word.raw))', 'if (false && ASSIGNMENT_TARGET.test(done.word.raw))')] },
  { id: "m1659-a-shift-is-always-a-heredoc-start", mutant: "M1659", defect: "a << inside an arithmetic span is still registered as a heredoc start, so the span is read but its shift hides the lines after it", killedBy: [HD_SHIFT], edits: [swap(HD_LEXER, 'const shift = (token.op === "<<" || token.op === "<<-") && token.start < plainUntil;', "const shift = false;")] },
  { id: "m1660-a-legacy-arithmetic-expansion-is-not-read", mutant: "M1660", defect: "$[ ... ] is not read as a word of its own, so the << in echo $[1<<2] opens a heredoc and a substitution inside the brackets is not judged", killedBy: [HD_SHIFT, HD_ARITHMETIC_RUNS], edits: [swap(HD_WORDS, 'else if (c === "$" && text[i + 1] === "[") take(readBracket(text, i, word));', "else if (false) take(readBracket(text, i, word));")] },
  { id: "m1661-a-substitution-in-a-parameter-expansion-is-dropped", mutant: "M1661", defect: "the substitutions inside a ${...} parameter expansion of a word are not recorded, so the push in echo ${x:-$(git push origin feat/x)} is never judged as a unit", killedBy: [HD_UNIT_PARAM], edits: [swap(HD_WORDS, "for (const sub of nestedSubstitutions(text.slice(at + 2, stop))) word.subs.push(sub);", "for (const sub of []) word.subs.push(sub);")] },
  { id: "m1662-a-subshell-in-a-substitution-is-arithmetic", mutant: "M1662", defect: "$(( is arithmetic whenever the inner parenthesis closes, so $((git push origin feat/x) ) is read as a number and its push is never judged", killedBy: [HD_ARITHMETIC_RUNS], edits: [swap(HD_SCAN, 'const arith = inner >= 0 && text[inner + 1] === ")";', "const arith = inner >= 0;")] },
  { id: "m1663-a-backtick-body-keeps-its-escapes", mutant: "M1663", defect: "the text of a backtick substitution keeps the backslashes before a dollar, a backtick and a backslash, so a command that a nested backtick form runs is read as literal text", killedBy: [HD_BODY_RUNS], edits: [swap(HD_SCAN, ', "$1");', ', "");')] },
  { id: "m1664-single-quotes-hide-a-body-substitution", mutant: "M1664", defect: "a single quote in a heredoc body hides the text up to the next one, so it's $(git push origin feat/x) don't is allowed", killedBy: [HD_UNIT_APOSTROPHE, HD_BODY_RUNS], edits: [swap(HD_SCAN, `else if (c === "'" && singleQuotes) i = skipSingle(text, i);`, `else if (c === "'") i = skipSingle(text, i);`)] },
];
