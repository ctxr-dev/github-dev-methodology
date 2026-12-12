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

function answerOf(world, client, command) {
  const { env } = world;
  const payload = { session_id: "sess-1", cwd: world.worktree, permission_mode: MODE[client], hook_event_name: "PreToolUse", tool_name: SHELL_TOOL[client], tool_input: { command }, tool_use_id: "call-1" };
  const ports = { account: env.home, home: env.home, exec: env.exec, now: () => env.clock.now, deadlineMs: 600_000, script: "/p/scripts/calmer.mjs", masker };
  return runHook({ client, event: "PreToolUse", payload, env: {}, ports });
}

const ruleOf = (answer) => (answer.d === "allow" ? null : /^([a-z-]+):/.exec(answer.r)[1]);

async function judgedEverywhere(t, cases, expected) {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  for (const [name, command] of Object.entries(cases)) {
    for (const client of CLIENTS) assert.equal(ruleOf(await answerOf(world, client, command)), expected, `${client}: ${name}`);
  }
}

const RUNS_THE_PUSH = {
  "a substitution in an unquoted heredoc body": `cat <<EOF\n$(${PUSH})\nEOF`,
  "a backtick substitution in an unquoted heredoc body": `cat <<EOF\n${TICK}${PUSH}${TICK}\nEOF`,
  "a substitution after a harmless one": `cat <<EOF\n$(echo hi) $(${PUSH})\nEOF`,
  "a brace group inside the substitution": `cat <<EOF\n$({ ${PUSH}; })\nEOF`,
  "padding inside the substitution": `cat <<EOF\n$(  ${PUSH}  )\nEOF`,
  "a substitution in a tab stripped body": `cat <<-EOF\n\t$(${PUSH})\n\tEOF`,
  "a substitution after an escaped backslash": `cat <<EOF\n\\\\$(${PUSH})\nEOF`,
  "a substitution in a parameter default": `cat <<EOF\n\${x:-$(${PUSH})}\nEOF`,
  "a backtick in a parameter default": `cat <<EOF\n\${x:-${TICK}${PUSH}${TICK}}\nEOF`,
  "a substitution in arithmetic": `cat <<EOF\n$(( $(${PUSH}; echo 1) + 1 ))\nEOF`,
  "a substitution in a legacy arithmetic expansion": `cat <<EOF\n$[ $(${PUSH}; echo 1) + 1 ]\nEOF`,
  "a substitution that spans lines": `cat <<EOF\n$(\n${PUSH}\n)\nEOF`,
  "a substitution split by a line continuation": `cat <<EOF\n$\\\n(${PUSH})\nEOF`,
  "a substitution in the second heredoc": `cat <<A <<B\nplain\nA\n$(${PUSH})\nB`,
  "a substitution in an unquoted heredoc after a quoted one": `cat <<'A' <<B\nplain\nA\n$(${PUSH})\nB`,
  "a substitution in a heredoc inside a substitution": `echo $(cat <<EOF\n$(${PUSH})\nEOF\n)`,
  "a quoted parenthesis inside the substitution": `cat <<EOF\n$(echo "a)b"; ${PUSH})\nEOF`,
  "a lone apostrophe before the substitution": `cat <<EOF\nit's $(${PUSH}) don't\nEOF`,
  "single quote characters around the substitution": `cat <<EOF\n'$(${PUSH})'\nEOF`,
  "a heredoc whose command redirects its output": `cat <<EOF > out.txt\n$(${PUSH})\nEOF`,
  "a heredoc whose command is piped": `cat <<EOF | cat\n$(${PUSH})\nEOF`,
  "a nested backtick substitution": `cat <<EOF\n${TICK}echo \\${TICK}${PUSH}\\${TICK}${TICK}\nEOF`,
  "a terminator that a line continuation joins": `cat <<EOF\nEO\\\nF\n${PUSH}\nEOF`,
};

const STAYS_LITERAL = {
  "a single quoted delimiter": `cat <<'EOF'\n$(${PUSH})\nEOF`,
  "a double quoted delimiter": `cat <<"EOF"\n$(${PUSH})\nEOF`,
  "a delimiter with a backslash": `cat <<\\EOF\n$(${PUSH})\nEOF`,
  "a delimiter with a quoted letter": `cat <<E"O"F\n$(${PUSH})\nEOF`,
  "a delimiter with an escaped letter": `cat <<E\\OF\n$(${PUSH})\nEOF`,
  "a backtick in a quoted body": `cat <<'EOF'\n${TICK}${PUSH}${TICK}\nEOF`,
  "an escaped dollar in an unquoted body": `cat <<EOF\n\\$(${PUSH})\nEOF`,
  "an escaped backtick in an unquoted body": `cat <<EOF\n\\${TICK}${PUSH}\\${TICK}\nEOF`,
  "push words in plain body text": `cat <<EOF\nrun ${PUSH} later\nEOF`,
  "a quoted body after an unquoted one": `cat <<A <<'B'\nplain\nA\n$(${PUSH})\nB`,
  "a line continuation in a quoted body": `cat <<'EOF'\nEO\\\nF\n${PUSH}\nEOF`,
  "a harmless substitution in an unquoted body": `cat <<EOF\n$(date) and ${TICK}echo hi${TICK} and \${x:-none}\nEOF`,
};

test("a substitution in an unquoted heredoc body is judged as a command on every client", async (t) => {
  await judgedEverywhere(t, RUNS_THE_PUSH, "one-simple-command");
});

test("a heredoc body that the shell does not expand stays literal on every client", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  for (const [name, command] of Object.entries(STAYS_LITERAL)) {
    for (const client of CLIENTS) assert.deepEqual(await answerOf(world, client, command), { d: "allow" }, `${client}: ${name}`);
  }
});

test("a substitution in a heredoc body is judged by the same rows as one in a double quoted string", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  for (const client of CLIENTS) {
    const quoted = await answerOf(world, client, `echo "$(${PUSH})"`);
    assert.deepEqual(await answerOf(world, client, `cat <<EOF\n$(${PUSH})\nEOF`), quoted, client);
    assert.deepEqual(await answerOf(world, client, `cat <<EOF\n${TICK}${PUSH}${TICK}\nEOF`), quoted, client);
  }
});

const SHIFT_THEN_PUSH = {
  "a shift in a double parenthesis command": `(( x = 1 << 2 ))\n${PUSH}`,
  "a shift with no spaces": `((x=1<<2))\n${PUSH}`,
  "a shift in the header of a for loop": `for ((i = 1 << 2; i < 9; i++)); do :; done\n${PUSH}`,
  "a shift in a legacy arithmetic expansion": `echo $[1<<2]\n${PUSH}`,
  "a shift in a legacy expansion with spaces": `echo $[ 1 << 2 ]\n${PUSH}`,
  "a shift in an array literal": `x=(1<<2)\n${PUSH}`,
  "a shift after a pipe": `true | (( x = 1 << 2 ))\n${PUSH}`,
  "a shift after then": `if true; then (( x = 1 << 2 )); fi\n${PUSH}`,
  "a shift after and": `true && (( 1 << 2 ))\n${PUSH}`,
  "a shift after a negation": `! (( 1 << 2 ))\n${PUSH}`,
  "a shift in a brace group": `{ (( 1 << 2 )); }\n${PUSH}`,
  "a shift after time": `time (( 1 << 2 ))\n${PUSH}`,
  "a shift in a while condition": `while (( 1 << 2 )); do break; done\n${PUSH}`,
  "two shifts in a row": `(( 1 << 2 ))\n(( 1 << 3 ))\n${PUSH}`,
  "two shifts in one command": `(( a = 1 << 2, b = 3 << 4 ))\n${PUSH}`,
  "a shift before a comment that names a heredoc": `(( x = 1 << 2 )) # <<EOF\n${PUSH}`,
  "a shift followed by a real heredoc": `(( x = 1 << 2 ))\ncat <<EOF\n$(${PUSH})\nEOF`,
  "a here string": `cat <<< word\n${PUSH}`,
  "a here string with no space": `cat <<<word\n${PUSH}`,
};

test("a shift in an arithmetic command is not a heredoc, so the next line is judged on every client", async (t) => {
  await judgedEverywhere(t, SHIFT_THEN_PUSH, "one-simple-command");
});

const REAL_HEREDOC_AFTER_ARITHMETIC = {
  "a heredoc after an arithmetic command": `(( x = 1 + 2 ))\ncat <<EOF\nrun ${PUSH} later\nEOF`,
  "a heredoc after a substitution that shifts": `echo $(( 1 << 2 )); cat <<EOF\nrun ${PUSH} later\nEOF`,
  "a heredoc whose delimiter is a digit": `cat <<2\nrun ${PUSH} later\n2`,
};

test("a real heredoc next to arithmetic still hides its literal body on every client", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  for (const [name, command] of Object.entries(REAL_HEREDOC_AFTER_ARITHMETIC)) {
    for (const client of CLIENTS) assert.deepEqual(await answerOf(world, client, command), { d: "allow" }, `${client}: ${name}`);
  }
});

test("a plain push is denied and a plain list is allowed on every client", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  for (const client of CLIENTS) {
    assert.equal(ruleOf(await answerOf(world, client, PUSH)), "lock-push", client);
    assert.deepEqual(await answerOf(world, client, "ls"), { d: "allow" }, client);
  }
});

const SUBSTITUTION_IN_ARITHMETIC = {
  "a substitution in a legacy arithmetic expansion": `echo $[ $(${PUSH}; echo 1) + 1 ]`,
  "a substitution in an arithmetic expansion": `echo $(( $(${PUSH}; echo 1) + 1 ))`,
  "a substitution in an arithmetic command": `(( x = $(${PUSH}; echo 1) ))`,
  "a subshell at the start of a substitution": `echo $((${PUSH}) )`,
  "a substitution with a quoted letter in a legacy arithmetic expansion": `echo $[ $(g'i't push origin feat/x; echo 1) + 1 ]`,
};

test("a substitution in arithmetic is judged as a command on every client", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  for (const [name, command] of Object.entries(SUBSTITUTION_IN_ARITHMETIC)) {
    for (const client of CLIENTS) assert.notEqual((await answerOf(world, client, command)).d, "allow", `${client}: ${name}`);
  }
});

const ONE_COMMAND_WITH_BODY = {
  "a push with a quoted body that holds a substitution and a list": `${PUSH} <<'EOF'\n$(date); ls\nEOF`,
  "a push with an unquoted body that holds list and pipe characters": `${PUSH} <<EOF\nplain; text | here && more\nEOF`,
};

test("a heredoc body with grouping characters does not make a push more than one command", async (t) => {
  await judgedEverywhere(t, ONE_COMMAND_WITH_BODY, "lock-push");
});
