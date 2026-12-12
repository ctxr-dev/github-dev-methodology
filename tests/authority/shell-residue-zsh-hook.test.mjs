import assert from "node:assert/strict";
import { test } from "node:test";
import { CARRIER, GROUPED, HIDDEN, LOCK, PUSH, PUSH_TEXT, mismatches, unknown, withPreamble } from "./lib/residue-kit.mjs";

const TICK = "`";
const PROMPT_VALUE = `$(${PUSH})`;

const PRINT_P = {
  "print -P of a quoted variable": 'print -P "$x"',
  "print -P of an unquoted variable": "print -P $x",
  "print -P of a braced variable": 'print -P "${x}"',
  "print -P after two dashes": 'print -P -- "$x"',
  "print -rP": 'print -rP -- "$x"',
  "print -Pr": 'print -Pr "$x"',
  "print -Pn": 'print -Pn "$x"',
  "print with separate flags": 'print -r -P "$x"',
  "print with a descriptor flag": 'print -u 2 -P "$x"',
  "print into a variable": 'print -v out -P "$x"',
  "print -P of text around a variable": 'print -P "%F{red}$x%f"',
  "print -P in a loop": 'for i in 1; do print -P "$x"; done',
  "print -P after noglob": 'noglob print -P "$x"',
  "print -P after builtin": 'builtin print -P "$x"',
  "print -P in a substitution": 'echo "$(print -P "$x")"',
  "print -P inside zsh -c": "zsh -c 'print -P \"$x\"'",
};

const DOUBLE_PERCENT = {
  "a quoted expansion": 'echo "${(%%)x}"',
  "an unquoted expansion": "echo ${(%%)x}",
  "an expansion in an assignment": "y=${(%%)x}",
  "an expansion with another flag": "echo ${(%%e)x}",
  "an expansion with a flag before": "echo ${(Q%%)x}",
  "an expansion with the flag twice apart": "echo ${(%e%)x}",
  "an expansion inside another": "echo ${${(%%)x}}",
  "an expansion of a nested expansion": "echo ${(%%)${:-$x}}",
  "an expansion in a default": 'echo "${y:-${(%%)x}}"',
  "an expansion with the option set": "setopt prompt_subst; echo ${(%%)x}",
  "an expansion in a here-string": 'cat <<< "${(%%)x}"',
};

const LITERAL_TEXT = {
  "a single-quoted substitution": [`print -P '$(${PUSH})'`, HIDDEN],
  "a single-quoted substitution with the option set": [`setopt prompt_subst; print -P '$(${PUSH})'`, HIDDEN],
  "a single-quoted backtick substitution": [`print -P '${TICK}${PUSH}${TICK}'`, HIDDEN],
  "a single-quoted arithmetic substitution": [`print -P '$[ a[$(${PUSH})] ]'`, LOCK],
  "a double-quoted escaped substitution": [`print -P "\\$(${PUSH})"`, HIDDEN],
  "a single-quoted substitution of a harmless command": ["print -P '$(date)'", CARRIER],
  "a single-quoted variable": ["print -P '$x'", CARRIER],
};

const PROMPT_NAMES = ["PROMPT", "PROMPT2", "PROMPT4", "RPROMPT", "RPROMPT2", "RPS1", "RPS2", "SPROMPT"];

function promptTable() {
  const table = {};
  for (const name of PROMPT_NAMES) {
    table[`${name} by an exported assignment`] = [`export ${name}='${PROMPT_VALUE}'`, LOCK];
    table[`${name} by an assignment before a command`] = [`${name}='${PROMPT_VALUE}' zsh -f -c true`, LOCK];
    table[`${name} with a variable`] = [`export ${name}=$p`, CARRIER];
  }
  table["PROMPT with the option set, then printed"] = [`setopt prompt_subst; export PROMPT='${PROMPT_VALUE}'; print -P "$PROMPT"`, GROUPED];
  return table;
}

const STAYS_ALLOWED = {
  "print -P of plain prompt escapes": ["print -P '%F{red}hi%f'", null],
  "print -P of the usual prompt": ["print -P '%n@%m %~ %# '", null],
  "print -rP of plain text": ["print -rP -- 'done'", null],
  "print of a variable": ['print "$x"', null],
  "print -r of a variable": ['print -r -- "$x"', null],
  "print -n of text": ["print -n hello", null],
  "a variable after two dashes that looks like a flag": ['print -- -P "$x"', null],
  "single-percent expansion of a variable": ["echo ${(%)x}", null],
  "the upper-case flag": ["echo ${(U)x}", null],
  "the join flag": ['echo "${(j:,:)a}"', null],
  "the option set alone": ["setopt prompt_subst", null],
  "a harmless prompt": ["PROMPT='%~ %# '", null],
  "a harmless right prompt": ["export RPROMPT='%T'", null],
  "a prompt with a harmless substitution": ["PROMPT='$(date +%H) %# '", null],
  "a single-quoted double-percent text": ["echo '${(%%)x}'", null],
  "a plain push is still a push": [PUSH, LOCK],
};

const TABLES = {
  "print -P of text that holds a variable is held on every client": { ...withPreamble(PUSH_TEXT, PRINT_P, HIDDEN, "with a push in the variable"), ...unknown(PRINT_P) },
  "a double-percent expansion is held on every client": { ...withPreamble(PUSH_TEXT, DOUBLE_PERCENT, HIDDEN, "with a push in the variable"), ...unknown(DOUBLE_PERCENT) },
  "print -P of literal text that holds a substitution is held on every client": LITERAL_TEXT,
  "a zsh prompt variable with a readable value is judged for the commands in it on every client": promptTable(),
  "the same zsh words around harmless text stay allowed on every client": STAYS_ALLOWED,
};

for (const [title, table] of Object.entries(TABLES)) {
  test(title, async (t) => {
    assert.deepEqual(await mismatches(t, table), []);
  });
}

test("a held zsh prompt call is held the same way when the push setting is scoped", async (t) => {
  const table = {
    "print -P of a variable, scoped": [`${PUSH_TEXT}; ${PRINT_P["print -P of a quoted variable"]}`, HIDDEN],
    "print -P of a variable, scoped, without a push": [PRINT_P["print -P of a quoted variable"], CARRIER],
    "a double-percent expansion, scoped": [`${PUSH_TEXT}; ${DOUBLE_PERCENT["a quoted expansion"]}`, HIDDEN],
  };
  assert.deepEqual(await mismatches(t, table, "scoped"), []);
});
