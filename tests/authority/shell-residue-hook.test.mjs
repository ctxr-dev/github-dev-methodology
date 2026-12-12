import assert from "node:assert/strict";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { allLocks, hookWorld } from "../launcher/lib/hook-world.mjs";
import { masker } from "../launcher/lib/secret-env.mjs";

const CLIENTS = ["claude", "codex", "omp"];
const SHELL_TOOL = { claude: "Bash", codex: "Bash", omp: "bash" };
const MODE = { claude: "default", codex: "bypassPermissions", omp: "default" };
const ASKED = { claude: "ask", codex: "deny", omp: "deny" };
const PUSH = "git push origin feat/x";
const TICK = "`";
const LOCK = "lock-push";
const CARRIER = "unresolved-carrier";
const HIDDEN = "run a plain git push";
const GROUPED = "one-simple-command";
const ASK_RULES = new Set([CARRIER, "variable-command"]);
const CARRIED = `p='$(${PUSH})'`;
const PUSH_TEXT = `x='$(${PUSH})'`;

function answerOf(world, client, command) {
  const { env } = world;
  const payload = { session_id: world.session.id, cwd: world.worktree, permission_mode: MODE[client], hook_event_name: "PreToolUse", tool_name: SHELL_TOOL[client], tool_input: { command }, tool_use_id: "call-1" };
  const ports = { account: env.home, home: env.home, exec: env.exec, now: () => env.clock.now, deadlineMs: 600_000, script: "/p/scripts/calmer.mjs", masker };
  return runHook({ client, event: "PreToolUse", payload, env: {}, ports });
}

const ruleOf = (answer) => (answer.d === "allow" ? null : /^([a-z-]+):/.exec(answer.r)?.[1] ?? answer.r);
const decisionOf = (client, rule) => (rule === null ? "allow" : ASK_RULES.has(rule) ? ASKED[client] : "deny");

async function mismatches(t, table, lock = "never") {
  const world = await hookWorld(t, { permissions: allLocks(lock) });
  const found = [];
  for (const [name, [command, rule]] of Object.entries(table)) {
    for (const client of CLIENTS) {
      const answer = await answerOf(world, client, command);
      const want = decisionOf(client, rule);
      if (ruleOf(answer) !== rule || answer.d !== want) found.push(`${client}: ${name}: expected ${want} ${rule}, got ${answer.d} ${ruleOf(answer)}`);
    }
  }
  return found;
}

const withPreamble = (preamble, tails, rule, suffix) => Object.fromEntries(Object.entries(tails).map(([name, tail]) => [`${name}, ${suffix}`, [preamble === "" ? tail : `${preamble}; ${tail}`, rule]]));
const carried = (tails) => withPreamble(CARRIED, tails, HIDDEN, "with a push in the variable");
const unknown = (tails) => withPreamble("", tails, CARRIER, "with a variable from outside the call");

const SUBSCRIPTS = {
  "an arithmetic expansion": "echo $(( a[$p] ))",
  "an arithmetic expansion with a braced variable": "echo $(( a[${p}] ))",
  "an arithmetic expansion with spaces": "echo $(( a[ $p ] ))",
  "an arithmetic expansion with a quoted variable": 'echo $(( a["$p"] ))',
  "an arithmetic expansion with a nested subscript": "echo $(( b[a[$p]] ))",
  "an arithmetic expansion with a sum": "echo $(( 1 + a[$p] ))",
  "an arithmetic expansion with a variable after a nested subscript": "echo $(( a[b[1]+$p] ))",
  "an arithmetic expansion with a variable in the second subscript": "echo $(( a[1] + b[$p] ))",
  "the old bracket form of arithmetic": "echo $[ a[$p] ]",
  "an arithmetic expansion in double quotes": 'echo "$(( a[$p] ))"',
  "an arithmetic expansion in an assignment": "x=$(( a[$p] ))",
  "an arithmetic command": "(( a[$p] ))",
  "an arithmetic command with an assignment": "(( a[$p]=1 ))",
  "an arithmetic command with an increment": "((a[$p]++))",
  "an arithmetic command in a condition": "if (( a[$p] )); then :; fi",
  "an arithmetic for loop": "for (( i=a[$p]; i<0; i++ )); do :; done",
  "let in double quotes": 'let "a[$p]=1"',
  "let with a value": 'let "x=a[$p]"',
  "let in single quotes": "let 'a[$p]=1'",
  "read into a subscript": 'read "a[$p]" <<< x',
  "printf into a subscript": 'printf -v "a[$p]" x',
  "an integer variable that is assigned later": 'declare -i n; n="a[$p]"',
  "an integer variable with a value": 'declare -i n="a[$p]"',
  "an integer variable made by typeset": 'typeset -i n="a[$p]"',
  "a variable test of a subscript": 'test -v "a[$p]"',
  "a variable test with a bracket": '[ -v "a[$p]" ]',
  "a variable test with a double bracket": '[[ -v "a[$p]" ]]',
  "an arithmetic comparison": "[[ a[$p] -eq 1 ]]",
  "declare of a quoted subscript": 'declare "a[$p]"=1',
  "declare of a subscript": "declare a[$p]=1",
  "export of a quoted subscript": 'export "a[$p]"=1',
  "unset of a subscript": 'a=(1 2); unset "a[$p]"',
  "a nested subscript in a parameter expansion": "echo ${a[a[$p]]}",
  "a substring offset": "x=abc; echo ${x:a[$p]:1}",
};

const AT_P = {
  "a quoted expansion": 'echo "${x@P}"',
  "an unquoted expansion": "echo ${x@P}",
  "an expansion in an assignment": "y=${x@P}",
  "an expansion of all elements": 'echo "${x[@]@P}"',
  "an indirect expansion": 'echo "${!x@P}"',
  "an expansion inside a default": 'echo "${y:-${x@P}}"',
  "an expansion in a substitution": 'echo "$(echo "${x@P}")"',
  "an expansion in a here-string": 'cat <<< "${x@P}"',
  "an expansion in a heredoc": "cat <<EOF\n${x@P}\nEOF",
  "an expansion after a colon": ': "${x@P}"',
};

const PS_VALUE = `$(${PUSH})`;
const PS_FORMS = {
  "a plain assignment": (name) => `${name}='${PS_VALUE}'; set -x; true`,
  "an exported assignment": (name) => `export ${name}='${PS_VALUE}'`,
  "an assignment before a command": (name) => `${name}='${PS_VALUE}' bash -x -c true`,
  "declare": (name) => `declare ${name}='${PS_VALUE}'`,
  "declare -x": (name) => `declare -x ${name}='${PS_VALUE}'`,
  "typeset": (name) => `typeset ${name}='${PS_VALUE}'`,
  "readonly": (name) => `readonly ${name}='${PS_VALUE}'`,
  "an appended assignment": (name) => `${name}+='${PS_VALUE}'`,
  "a double-quoted value with an escaped dollar": (name) => `${name}="\\$(${PUSH})"`,
  "a backtick value": (name) => `${name}='${TICK}${PUSH}${TICK}'`,
  "a value in a default": (name) => `${name}='\${x:-$(${PUSH})}'`,
};

const GROUPED_FORMS = new Set(["a plain assignment", "a double-quoted value with an escaped dollar"]);
const promptRule = (form) => (GROUPED_FORMS.has(form) ? GROUPED : LOCK);

function readablePrompts() {
  const table = {};
  for (const [form, build] of Object.entries(PS_FORMS)) table[`PS4 by ${form}`] = [build("PS4"), promptRule(form)];
  for (const name of ["PS0", "PS1", "PS2"]) {
    for (const form of ["a plain assignment", "an exported assignment", "an assignment before a command", "declare"]) table[`${name} by ${form}`] = [PS_FORMS[form](name), promptRule(form)];
  }
  table["PS4 by an octal escape for a harmless substitution"] = ["PS4='\\044(date)'", null];
  table["PS4 by an octal escape for a push"] = ["export PS4='\\044(git push origin feat/x)'", LOCK];
  return table;
}

const UNREADABLE_PROMPTS = {
  "a plain assignment of a variable": [`${CARRIED}; PS4=$p; set -x; true`, HIDDEN],
  "a double-quoted variable": [`${CARRIED}; PS4="$p"; set -x; true`, HIDDEN],
  "a variable inside text": [`${CARRIED}; export PS4="+ $p "`, HIDDEN],
  "declare with a variable": [`${CARRIED}; declare PS4=$p`, HIDDEN],
  "an assignment of a variable before a command": [`${CARRIED}; PS4=$p bash -x -c true`, HIDDEN],
  "printf into the trace prompt": [`${CARRIED}; printf -v PS4 '%s' "$p"`, HIDDEN],
  "read into the trace prompt": [`${CARRIED}; read PS4 <<< "$p"`, HIDDEN],
  "a variable in PS0": ["PS0=$p", CARRIER],
  "a variable in PS1": ["PS1=$p", CARRIER],
  "a variable in PS2": ["PS2=$p", CARRIER],
  "a variable in PS4": ["PS4=$p; set -x; true", CARRIER],
  "a command substitution that makes the value": ['export PS1="$(cat prompt.txt)"', CARRIER],
  "an exported variable": ["export PS4=$p", CARRIER],
  "readonly with a variable": ["readonly PS4=$p", CARRIER],
  "typeset with a variable": ["typeset PS1=$p", CARRIER],
};

const STAYS_ALLOWED = {
  "an arithmetic expansion with plain subscripts": ["echo $((a[1]+2))", null],
  "an arithmetic expansion without a subscript": ["echo $(( 1 + 2 ))", null],
  "a variable in arithmetic without a subscript": ["i=1; echo $(( i + 2 ))", null],
  "a parameter expansion with a variable subscript": ['i=1; a=(1 2); echo "${a[$i]}"', null],
  "a parameter expansion with a variable subscript in arithmetic": ["echo $(( ${a[$i]} + 1 ))", null],
  "let without a subscript": ["let 'a=1+2'", null],
  "a single-quoted subscript text": ["echo 'a[$p]'", null],
  "a character class with a variable": ['grep "[$chars]" f.txt', null],
  "printf with a subscripted argument": ["printf '%s\\n' \"${a[$i]}\"", null],
  "a subscript that holds a number": ["echo $(( a[2] ))", null],
  "reading PS1": ['echo "$PS1"', null],
  "reading the other prompts": ["printf '%s\\n' \"$PS0\" \"$PS2\" \"${PS4}\"", null],
  "the quote transformation": ['x=hi; echo "${x@Q}"', null],
  "the upper-case transformation": ['x=hi; echo "${x@U}"', null],
  "a single-quoted prompt transformation": ["echo '${x@P}'", null],
  "an at sign and a letter P in text": ["echo user@Plan.example", null],
  "a harmless PS1": ["PS1='\\u@\\h:\\w\\$ '", null],
  "a harmless PS4": ["PS4='+ '", null],
  "a harmless PS1 in double quotes": ['export PS1="\\[\\e[32m\\]\\u\\[\\e[0m\\]\\$ "', null],
  "a trace prompt that names the line": ["PS4='+ ${BASH_SOURCE}:${LINENO}: '", null],
  "a trace prompt with a harmless substitution": ["PS4='+ $(date +%s) '", null],
  "the select prompt": ["PS3='Pick one: '", null],
  "a bracketed value with a variable and no arithmetic": ['re="[$chars]+"; grep "$re" f.txt', null],
  "a bracketed value with a variable that is only printed": ['p="b[$q]"; echo "$p"', null],
  "a plain push is still a push": [PUSH, LOCK],
};

const BRIDGES = {
  "a value with a variable in a subscript that arithmetic reads by name": [`q='$(${PUSH})'; p="b[$q]"; echo $(( p ))`, HIDDEN],
  "a value with a variable in a subscript that an arithmetic command reads": [`q='$(${PUSH})'; p="b[$q]"; (( p ))`, HIDDEN],
  "a value with a variable in a subscript that let reads": [`q='$(${PUSH})'; p="b[$q]"; let p`, HIDDEN],
  "an exported value with a variable in a subscript": [`q='$(${PUSH})'; export p="b[$q]"; echo $(( p + 1 ))`, HIDDEN],
  "a declared value with a variable in a subscript": [`q='$(${PUSH})'; declare p="b[$q]"; echo $(( p ))`, HIDDEN],
  "an env prefix value with a variable in a subscript": [`q='$(${PUSH})'; p="b[$q]" true; echo $(( 1 + 1 ))`, HIDDEN],
  "a value with a variable from outside the call": ['p="b[$q]"; echo $(( p ))', CARRIER],
};

const ARITHMETIC_COMMANDS = ["an arithmetic command", "an arithmetic command with an assignment", "an arithmetic command with an increment", "an arithmetic command in a condition"];

function subscriptTable() {
  const table = { ...carried(SUBSCRIPTS), ...unknown(SUBSCRIPTS) };
  for (const name of ARITHMETIC_COMMANDS) table[`${name}, with a variable from outside the call`][1] = "variable-command";
  return table;
}

const TABLES = {
  "a variable inside an arithmetic subscript is held on every client": subscriptTable(),
  "an @P expansion is held on every client": { ...withPreamble(PUSH_TEXT, AT_P, HIDDEN, "with a push in the variable"), ...unknown(AT_P) },
  "a prompt variable with a readable value is judged for the commands in it on every client": readablePrompts(),
  "a prompt variable with a value that cannot be read is held on every client": UNREADABLE_PROMPTS,
  "the same words around harmless text stay allowed on every client": STAYS_ALLOWED,
};

for (const [title, table] of Object.entries(TABLES)) {
  test(title, async (t) => {
    assert.deepEqual(await mismatches(t, table), []);
  });
}

test("a held call is held the same way when the push setting is scoped", async (t) => {
  const picks = ["an arithmetic expansion", "let in double quotes", "an integer variable that is assigned later"];
  const table = {
    ...Object.fromEntries(picks.map((name) => [`${name}, scoped`, [`${CARRIED}; ${SUBSCRIPTS[name]}`, HIDDEN]])),
    "a quoted expansion, scoped": [`${PUSH_TEXT}; ${AT_P["a quoted expansion"]}`, HIDDEN],
    "a prompt variable, scoped": [`${CARRIED}; PS4=$p; set -x; true`, HIDDEN],
    "a subscript without a push, scoped": [SUBSCRIPTS["an arithmetic expansion"], CARRIER],
  };
  assert.deepEqual(await mismatches(t, table, "scoped"), []);
});

test("a value with a variable in a subscript is held when the call evaluates arithmetic on every client", async (t) => {
  assert.deepEqual(await mismatches(t, BRIDGES), []);
});
