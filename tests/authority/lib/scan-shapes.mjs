import { isDeepStrictEqual } from "node:util";

const PUSH = "git push origin feat/z";

export const refused = (answer) => answer.d !== "allow";
export const allowed = (answer) => isDeepStrictEqual(answer, { d: "allow" });
const run = (size) => "(".repeat(size);
const nest = (size) => `${"$[".repeat(Math.floor(size / 3))}1${"]".repeat(Math.floor(size / 3))}`;
const lines = (size, unit) => unit.repeat(Math.floor(size / unit.length));

export const RUNS = {
  "a bare run": [(n) => `echo ${run(n)}`, allowed],
  "a bare run before a push": [(n) => `echo ${run(n)}; ${PUSH}`, refused],
  "a bare run after a push": [(n) => `${PUSH}; echo ${run(n)}`, refused],
  "a single quoted run": [(n) => `echo '${run(n)}'`, allowed],
  "a single quoted run before a push": [(n) => `echo '${run(n)}'; ${PUSH}`, refused],
  "a commit message that is a run": [(n) => `git commit -m '${run(n)}'`, refused],
  "a double quoted run": [(n) => `echo "${run(n)}"`, allowed],
  "a double quoted run before a push": [(n) => `echo "${run(n)}"; ${PUSH}`, refused],
  "a run in a comment": [(n) => `echo hi # ${run(n)}`, allowed],
  "a run in a comment before a push on the next line": [(n) => `echo hi # ${run(n)}\n${PUSH}`, refused],
  "a run in a quoted heredoc body": [(n) => `cat <<'EOF'\n${run(n)}\nEOF`, allowed],
  "a run in a heredoc body before a push": [(n) => `cat <<'EOF'\n${run(n)}\nEOF\n${PUSH}`, refused],
  "a run in an arithmetic expansion": [(n) => `echo $(( ${run(n)}`, allowed],
  "a run in an arithmetic expansion before a push": [(n) => `echo $(( ${run(n)}; ${PUSH}`, refused],
  "a run in an arithmetic command": [(n) => `(( ${run(n)}`, allowed],
  "a run of dollar brackets": [(n) => `echo ${lines(n, "$[")}`, allowed],
  "a run of dollar brackets before a push": [(n) => `echo ${lines(n, "$[")}; ${PUSH}`, refused],
  "a nest of dollar brackets": [(n) => `echo ${nest(n)}`, allowed],
  "a nest of dollar brackets before a push": [(n) => `echo ${nest(n)}; ${PUSH}`, refused],
  "a run of square brackets": [(n) => `echo ${lines(n, "[")}`, allowed],
  "a run of braces before a push": [(n) => `echo ${lines(n, "{")}; ${PUSH}`, refused],
  "a run of nested quoted substitutions": [(n) => `echo ${lines(n, '"$(')}`, allowed],
  "a run of nested quoted substitutions before a push": [(n) => `echo ${lines(n, '"$(')}; ${PUSH}`, refused],
  "a run of backslashes before a push": [(n) => `echo ${lines(n, "\\")}; ${PUSH}`, refused],
  "a run of command substitutions in braces": [(n) => `echo ${lines(n, "${ ")}`, refused],
  "a run of command substitutions in braces before a push": [(n) => `echo ${lines(n, "${ ")}; ${PUSH}`, refused],
  "a run of value substitutions in braces": [(n) => `echo ${lines(n, "${|")}`, refused],
  "a run of value substitutions in braces before a push": [(n) => `echo ${lines(n, "${|")}; ${PUSH}`, refused],
  "a run of split command substitutions in braces": [(n) => `echo ${lines(n, "${\\\n ")}`, refused],
  "a run of split command substitutions in braces before a push": [(n) => `echo ${lines(n, "${\\\n ")}; ${PUSH}`, refused],
  "a run of subscript openers": [(n) => `let '${lines(n, "a[")}'`, allowed],
  "a run of subscript openers before a push": [(n) => `let '${lines(n, "a[")}'; ${PUSH}`, refused],
  "a run of braces in a subscript": [(n) => `let 'a[${lines(n, "${x:-")}'`, refused],
  "a run of quotes in a subscript": [(n) => `let 'a[${lines(n, '"]')}'`, allowed],
};

export const CONTROLS = {
  "arithmetic commands in a row": [(n) => lines(Math.min(n, 16384), "(( x = 1 ));\n"), allowed],
  "arithmetic expansions in a row": [(n) => lines(n, "echo $(( (1 + 2) * (3 + 4) ));\n"), allowed],
  "calls in a quoted script": [(n) => `python3 -c '${lines(n - 20, "f(x);")}'`, allowed],
  "escaped groups in a row": [(n) => `echo ${lines(n, "\\(1\\)\\(2\\)")}`, allowed],
  "a nested arithmetic expansion": [(n) => `echo $(( ${run(Math.min(n, 1000))}1${")".repeat(Math.min(n, 1000))} ))`, allowed],
  "a push after balanced arithmetic": [(n) => `${lines(n - 30, "(( x = 1 ));\n")}${PUSH}`, refused],
  "command substitutions in braces in a row": [(n) => lines(n, "echo ${ echo hi; };\n"), allowed],
  "value substitutions in braces in a row": [(n) => lines(n, "echo ${| REPLY=hi; };\n"), allowed],
  "a push after balanced command substitutions in braces": [(n) => `${lines(n - 30, "echo ${ echo hi; };\n")}${PUSH}`, refused],
};

export const SHAPES = { ...RUNS, ...CONTROLS };

const GROWTH_SLACK_STEPS = 2000;
const GROWTH_FACTOR = 1.25;

export function growsLinearly(small, large) {
  return large.steps * small.length <= GROWTH_FACTOR * small.steps * large.length + GROWTH_SLACK_STEPS;
}

export const holdsParenRun = (make) => make(100).includes(run(100));
