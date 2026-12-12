import assert from "node:assert/strict";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { allLocks, hookWorld } from "../launcher/lib/hook-world.mjs";
import { masker } from "../launcher/lib/secret-env.mjs";

const CLIENTS = ["claude", "codex", "omp"];
const SHELL_TOOL = { claude: "Bash", codex: "Bash", omp: "bash" };
const MODE = { claude: "default", codex: "bypassPermissions", omp: "default" };
const PUSH = "git push origin feat/x";
const TICK = "`";
const LOCK = "lock-push";
const GROUPED = "one-simple-command";
const HIDDEN = "run a plain git push";

function answerOf(world, client, command) {
  const { env } = world;
  const payload = { session_id: world.session.id, cwd: world.worktree, permission_mode: MODE[client], hook_event_name: "PreToolUse", tool_name: SHELL_TOOL[client], tool_input: { command }, tool_use_id: "call-1" };
  const ports = { account: env.home, home: env.home, exec: env.exec, now: () => env.clock.now, deadlineMs: 600_000, script: "/p/scripts/calmer.mjs", masker };
  return runHook({ client, event: "PreToolUse", payload, env: {}, ports });
}

const ruleOf = (answer) => (answer.d === "allow" ? null : /^([a-z-]+):/.exec(answer.r)?.[1] ?? answer.r);

async function mismatches(t, table) {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const found = [];
  for (const [name, [command, rule]] of Object.entries(table)) {
    for (const client of CLIENTS) {
      const got = ruleOf(await answerOf(world, client, command));
      if (got !== rule) found.push(`${client}: ${name}: expected ${rule}, got ${got}`);
    }
  }
  return found;
}

const FUNCTION_HEADERS = {
  "a function header without parentheses, then a call": [`function f { ${PUSH}; }; f`, GROUPED],
  "a function header without a call": [`function f { ${PUSH}; }`, GROUPED],
  "a function header on two lines": [`function f\n{\n${PUSH}\n}\nf`, GROUPED],
  "a function header and its body in a one-line group with a redirect": [`function f { ${PUSH}; } >/dev/null; f`, GROUPED],
  "a zsh anonymous function": [`function { ${PUSH} }`, GROUPED],
  "a zsh function with two names": [`function f g { ${PUSH}; }; g`, GROUPED],
  "a function header with parentheses": [`function f() { ${PUSH}; }; f`, GROUPED],
  "a function with a subshell body": [`function f ( ${PUSH} ); f`, GROUPED],
  "a plain definition": [`f() { ${PUSH}; }; f`, GROUPED],
};

const TRAPS = {
  "a trap on exit": [`trap '${PUSH}' EXIT`, LOCK],
  "a trap after two dashes": [`trap -- '${PUSH}' EXIT`, LOCK],
  "a trap in double quotes": [`trap "${PUSH}" EXIT`, LOCK],
  "a trap on a signal number": [`trap '${PUSH}' 0`, LOCK],
  "a trap on err": [`trap '${PUSH}' ERR; false`, GROUPED],
  "a trap on debug": [`trap '${PUSH}' DEBUG; true`, GROUPED],
  "a trap on a signal that the call then sends": [`trap '${PUSH}' INT; kill -INT $$`, GROUPED],
  "a trap after a wrapper": [`command trap '${PUSH}' EXIT`, LOCK],
  "a trap whose action is built by the shell": [`c=git; trap "$c push origin feat/x" EXIT`, "variable-command"],
};

const COPROCESSES = {
  "a coprocess of a simple command": [`coproc ${PUSH}`, LOCK],
  "a coprocess of a group": [`coproc { ${PUSH}; }; sleep 1`, GROUPED],
  "a named coprocess of a group": [`coproc NAME { ${PUSH}; }`, GROUPED],
  "a coprocess of a subshell": [`coproc ( ${PUSH} )`, GROUPED],
};

const ZSH_MODIFIERS = {
  "noglob": [`noglob ${PUSH}`, LOCK],
  "nocorrect": [`nocorrect ${PUSH}`, LOCK],
  "noglob then nocorrect": [`noglob nocorrect ${PUSH}`, LOCK],
  "noglob before a wrapper": [`noglob command ${PUSH}`, LOCK],
  "repeat with a simple command": [`repeat 1 ${PUSH}`, LOCK],
  "repeat with a group": [`repeat 1 { ${PUSH} }`, GROUPED],
  "repeat with a do block": [`repeat 1 do ${PUSH}; done`, GROUPED],
};

const ALIASES = {
  "an alias made and used on three lines": [`shopt -s expand_aliases\nalias p='${PUSH}'\np`, GROUPED],
  "an alias made and used in one line": [`alias p='${PUSH}'; p`, GROUPED],
  "an alias that is only made": [`alias p='${PUSH}'`, LOCK],
  "an alias in double quotes": [`alias p="${PUSH}"; p`, GROUPED],
  "an alias after two dashes": [`alias -- p='${PUSH}'; p`, GROUPED],
  "an alias of the program only": [`alias g=git; g push origin feat/x`, GROUPED],
  "an alias of the program and the verb": [`alias g='git push'; g origin feat/x`, GROUPED],
  "an alias with a second one in the same command": [`alias a=true b='${PUSH}'; b`, GROUPED],
  "an alias after a wrapper": [`command alias p='${PUSH}'`, LOCK],
};

const SUBSCRIPTS = {
  "let with a quoted subscript": [`let 'a[$(${PUSH})]=1'`, LOCK],
  "let with a subscript in double quotes and an escaped dollar": [`let "a[\\$(${PUSH})]=1"`, GROUPED],
  "let with a backtick subscript": [`let 'a[${TICK}${PUSH}${TICK}]=1'`, LOCK],
  "let with escaped characters": [`let a\\[\\$\\(git\\ push\\ origin\\ feat/x\\)\\]=1`, LOCK],
  "read with a quoted subscript": [`read 'a[$(${PUSH})]' <<< x`, LOCK],
  "a quoted value that a later arithmetic command reads": [`x='a[$(${PUSH})]'; (( x ))`, GROUPED],
  "a quoted value that a later arithmetic expansion reads": [`x='a[$(${PUSH})]'; echo $(( x ))`, GROUPED],
  "a quoted value for an integer variable": [`declare -i n; n='a[$(${PUSH})]'`, GROUPED],
  "printf into a quoted subscript": [`printf -v 'a[$(${PUSH})]' x`, LOCK],
  "a variable test of a quoted subscript": [`[[ -v 'a[$(${PUSH})]' ]]`, LOCK],
  "test of a variable with a quoted subscript": [`test -v 'a[$(${PUSH})]'`, LOCK],
  "an ANSI-C quoted subscript": [`let $'a[$(${PUSH})]=1'`, LOCK],
  "a subscript that holds a harmless substitution first": [`let 'a[$(date)+$(${PUSH})]=1'`, LOCK],
};

const ZSH_EVALUATION = {
  "a glob qualifier with a delimited string": [`echo /tmp(e:'${PUSH}':)`, HIDDEN],
  "a glob qualifier with a bracketed string": [`echo /tmp(e['${PUSH}'])`, HIDDEN],
  "a glob qualifier after other qualifiers": [`echo /tmp(N.e:'${PUSH}':)`, HIDDEN],
  "a glob qualifier whose string is a variable": [`c='${PUSH}'; echo /tmp(e:"$c":)`, HIDDEN],
  "the expansion flag e": [`x='$(${PUSH})'; echo \${(e)x}`, HIDDEN],
  "the expansion flag e with other flags": [`x='$(${PUSH})'; echo \${(@e)x}`, HIDDEN],
  "a glob qualifier whose delimiter is a letter": [`echo /tmp(eX'${PUSH}'X)`, HIDDEN],
};

const GROUP_LOOKALIKES = {
  "an array literal": [`a=(${PUSH})`, GROUPED],
  "a negated subshell": [`!(${PUSH})`, GROUPED],
  "a subshell right after a keyword": [`if true; then(${PUSH}); fi`, GROUPED],
  "a PowerShell call with a parenthesis and no space": [`iex("${PUSH}")`, HIDDEN],
};

const STAYS_ALLOWED = {
  "a trap that prints": [`trap 'echo bye' EXIT`, null],
  "a trap that resets": [`trap - EXIT`, null],
  "a trap listing": [`trap -p`, null],
  "a function that prints": [`function f { echo hi; }; f`, null],
  "a plain function that prints": [`f() { echo hi; }; f`, null],
  "an alias of a harmless command": [`alias ll='ls -l'; ll`, null],
  "an alias of the program with a harmless verb": [`alias g=git; g status`, null],
  "noglob with a harmless command": [`noglob echo hi`, null],
  "nocorrect with a harmless command": [`nocorrect echo hi`, null],
  "repeat with a harmless command": [`repeat 2 echo hi`, null],
  "a coprocess of a harmless command": [`coproc echo hi`, null],
  "let with a plain subscript": [`let 'a[1]=2'`, null],
  "read into a plain subscript": [`read 'a[1]' <<< x`, null],
  "a quoted subscript with a harmless substitution": [`echo 'a[$(date)]'`, null],
  "an awk program with a field substitution": [`awk '{ print a[$(NF)] }' f.txt`, null],
  "a character class with a dollar and a parenthesis": [`grep -E '[$(]' f.txt`, null],
  "text with an e after a parenthesis in double quotes": [`echo "see (e.g. this)"`, null],
  "a glob with a plain qualifier": [`ls *(.)`, null],
  "a glob with a qualifier of letters": [`ls *(N.om[1])`, null],
  "a plain parameter expansion in zsh": [`echo \${(j:,:)path}`, null],
};

const TABLES = {
  "a function header runs its body on every client": FUNCTION_HEADERS,
  "a trap action is judged as a command on every client": TRAPS,
  "a coprocess is read through on every client": COPROCESSES,
  "the zsh precommand modifiers are read through on every client": ZSH_MODIFIERS,
  "an alias made in the call is judged as a command on every client": ALIASES,
  "a command substitution in a quoted subscript is judged on every client": SUBSCRIPTS,
  "text that zsh evaluates again is not allowed to hide a locked command on every client": ZSH_EVALUATION,
  "a group that looks like a glob qualifier is still judged on every client": GROUP_LOOKALIKES,
  "the same words around harmless text stay allowed on every client": STAYS_ALLOWED,
};

for (const [title, table] of Object.entries(TABLES)) {
  test(title, async (t) => {
    assert.deepEqual(await mismatches(t, table), []);
  });
}
