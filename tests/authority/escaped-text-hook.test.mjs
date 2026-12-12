import assert from "node:assert/strict";
import { test } from "node:test";
import { CARRIER, GROUPED, PUSH, mismatches } from "./lib/residue-kit.mjs";

const HEX = "git\\x20push origin feat/x";
const OCTAL = "git\\040push origin feat/x";

const ECHOES = {
  "echo with a hex escape": [`echo -e '${HEX}' | source /dev/stdin`, GROUPED],
  "echo with a hex escape and a dot": [`echo -e '${HEX}' | . /dev/stdin`, GROUPED],
  "echo with an octal escape": [`echo -e '${OCTAL}' | source /dev/stdin`, GROUPED],
  "echo with a zero octal escape": [`echo -e 'git\\0040push origin feat/x' | source /dev/stdin`, GROUPED],
  "echo with a tab by octal": [`echo -e 'git\\011push origin feat/x' | source /dev/stdin`, GROUPED],
  "echo with a tab": [`echo -e 'git\\tpush origin feat/x' | source /dev/stdin`, GROUPED],
  "echo with a unicode escape": [`echo -e 'git\\u0020push origin feat/x' | source /dev/stdin`, GROUPED],
  "echo with a newline escape before the push": [`echo -e 'echo hi\\ngit push origin feat/x' | source /dev/stdin`, GROUPED],
  "echo with the flags joined": [`echo -en '${HEX}' | source /dev/stdin`, GROUPED],
  "echo with the flags apart": [`echo -n -e '${HEX}' | source /dev/stdin`, GROUPED],
  "echo without a flag, as zsh runs it": [`echo '${HEX}' | source /dev/stdin`, GROUPED],
  "echo in a process substitution": [`source <(echo -e '${HEX}')`, GROUPED],
  "echo in a process substitution and a dot": [`. <(echo -e '${OCTAL}')`, GROUPED],
  "echo with an ansi string": [`echo $'${HEX}' | source /dev/stdin`, GROUPED],
};

const PRINTFS = {
  "printf with a hex escape": [`printf '${HEX}' | source /dev/stdin`, GROUPED],
  "printf with an octal escape": [`printf '${OCTAL}' | . /dev/stdin`, GROUPED],
  "printf with an octal escape without a zero": [`printf 'git \\160ush origin feat/x' | source /dev/stdin`, GROUPED],
  "printf with a trailing newline": [`printf '${HEX}\\n' | source /dev/stdin`, GROUPED],
  "printf with a b conversion": [`printf '%b' '${HEX}' | source /dev/stdin`, GROUPED],
  "printf with a b conversion and a newline": [`printf '%b\\n' '${OCTAL}' | source /dev/stdin`, GROUPED],
  "printf with a space in an argument": [`printf 'git%spush origin feat/x' ' ' | source /dev/stdin`, GROUPED],
  "printf with the words in two arguments": [`printf '%s' 'git' ' push origin feat/x' | source /dev/stdin`, GROUPED],
  "printf in a process substitution": [`source <(printf '${HEX}')`, GROUPED],
  "printf in a process substitution and a dot": [`. <(printf '${OCTAL}')`, GROUPED],
  "printf with a b conversion in a process substitution": [`source <(printf '%b' '${HEX}')`, GROUPED],
  "printf with a double dash": [`printf -- '${HEX}' | source /dev/stdin`, GROUPED],
  "printf to a file with a hex escape": [`printf '${HEX}' > f; . f`, GROUPED],
  "echo to a file with a hex escape": [`echo -e '${HEX}' > f; . f`, GROUPED],
  "printf with a percent sign before a harmful line": [`printf '100%%\\n${HEX}' | source /dev/stdin`, GROUPED],
};

const HELD = {
  "printf with a number conversion": ["printf '%d\\n' 5 | source /dev/stdin", CARRIER],
  "printf with a width": [`printf '%.3s%5s origin feat/x' gitx abc | source /dev/stdin`, CARRIER],
  "printf with a precision": [`printf '%.3s' 'echo hi' | source /dev/stdin`, CARRIER],
  "printf with a hex conversion": ["printf '%x' 10 | source /dev/stdin", CARRIER],
  "printf with a quoting conversion": [`printf '%q' 'echo hi' | source /dev/stdin`, CARRIER],
  "printf with a width taken from an argument": ["printf '%*s' 5 x | source /dev/stdin", CARRIER],
  "printf with a stray percent sign": ["printf '100% sure' | source /dev/stdin", CARRIER],
  "printf into a variable that is piped": [`printf -v out '%s' x | source /dev/stdin`, CARRIER],
  "printf with a number conversion in a process substitution": ["source <(printf '%d' 1)", CARRIER],
  "printf with a width in a process substitution": [`source <(printf '%.3s%5s origin feat/x' gitx abc)`, CARRIER],
  "printf with a number conversion to a file": ["printf '%d' 5 > f; . f", CARRIER],
  "printf with a width to a file": [`printf '%.3s%5s origin feat/x' gitx abc > f; . f`, CARRIER],
};

const CONTROLS = {
  "printf of a literal escape with a s conversion": [`printf '%s' '${HEX}' | source /dev/stdin`, null],
  "printf of an escaped backslash": [`printf 'git\\\\x20push origin feat/x' | source /dev/stdin`, null],
  "echo of an escaped backslash": [`echo -e 'git\\\\x20push origin feat/x' | source /dev/stdin`, null],
  "printf of a percent sign": ["printf 'echo 100%%' | source /dev/stdin", null],
  "printf of a harmless escape": ["printf 'echo\\x20hi' | source /dev/stdin", null],
  "echo of a harmless escape": ["echo -e 'echo\\x20hi' | source /dev/stdin", null],
  "printf of a harmless b conversion": ["printf '%b' 'echo\\x20hi' | source /dev/stdin", null],
  "printf of a harmless process substitution": ["source <(printf 'echo\\x20hi')", null],
  "printf to a file of a harmless escape": ["printf 'echo\\x20hi' > f; . f", null],
  "printf of a number that is not sourced": ["printf '%d\\n' 5", null],
  "printf of a width that is not sourced": ["printf '%5s' x > note.txt; cat note.txt", null],
  "printf into a variable that is not sourced": ["printf -v out '%s' hi; echo $out", null],
  "a push text that printf does not decode": [`printf '%s' '${HEX}' > notes.txt; . ./x.sh`, null],
};

const TABLES = {
  "echo escapes are decoded before the text is judged": ECHOES,
  "printf escapes are decoded before the text is judged": PRINTFS,
  "a printf that holds a conversion other than s, b or a percent sign is held": HELD,
  "escapes that a shell does not decode stay allowed": CONTROLS,
};

for (const [title, table] of Object.entries(TABLES)) {
  test(title, async (t) => {
    assert.deepEqual(await mismatches(t, table, "never", { f: "echo hi\n" }), []);
  });
}
