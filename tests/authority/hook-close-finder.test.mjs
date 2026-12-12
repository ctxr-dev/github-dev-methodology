import assert from "node:assert/strict";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { allLocks, hookWorld } from "../launcher/lib/hook-world.mjs";
import { masker } from "../launcher/lib/secret-env.mjs";

const CLIENTS = ["claude", "codex", "omp"];
const SHELL_TOOL = { claude: "Bash", codex: "Bash", omp: "bash" };
const MODE = { claude: "default", codex: "bypassPermissions", omp: "default" };
const PUSH = "git push origin feat/z";
const TICK = "`";

function answerOf(world, client, command) {
  const { env } = world;
  const payload = { session_id: "sess-1", cwd: world.worktree, permission_mode: MODE[client], hook_event_name: "PreToolUse", tool_name: SHELL_TOOL[client], tool_input: { command }, tool_use_id: "call-1" };
  const ports = { account: env.home, home: env.home, exec: env.exec, now: () => env.clock.now, deadlineMs: 600_000, script: "/p/scripts/calmer.mjs", masker };
  return runHook({ client, event: "PreToolUse", payload, env: {}, ports });
}

async function onEveryClient(t, cases, expectation) {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const offenders = [];
  for (const [name, command] of Object.entries(cases)) {
    for (const client of CLIENTS) {
      const answer = await answerOf(world, client, command);
      if (!expectation(answer)) offenders.push(`${client}: ${name} -> ${JSON.stringify(answer)}`);
    }
  }
  assert.deepEqual(offenders, []);
}

const refused = (answer) => answer.d !== "allow";
const allowed = (answer) => isDeepStrictEqual(answer, { d: "allow" });

const SINGLE_QUOTES_IN_ARITHMETIC = {
  "an arithmetic expansion": `echo $(( '$(${PUSH})' ))`,
  "an arithmetic command": `(( '$(${PUSH})' ))`,
  "an assignment in an arithmetic command": `(( x = '$(${PUSH})' ))`,
  "a legacy arithmetic expansion": `echo $[ '$(${PUSH})' ]`,
  "a backtick in an arithmetic expansion": `echo $(( '${TICK}${PUSH}${TICK}' ))`,
  "a backtick in an arithmetic command": `(( '${TICK}${PUSH}${TICK}' ))`,
  "a backtick in a legacy arithmetic expansion": `echo $[ '${TICK}${PUSH}${TICK}' ]`,
  "the header of a for loop": `for (( i = 0; i < '$(${PUSH})'; i++ )); do :; done`,
  "an arithmetic expansion in double quotes": `echo "$(( '$(${PUSH})' ))"`,
  "an arithmetic expansion in a heredoc body": `cat <<EOF\n$(( '$(${PUSH})' ))\nEOF`,
  "an arithmetic expansion in a substitution": `echo $(echo $(( '$(${PUSH})' )))`,
  "an arithmetic expansion in an assignment": `x=$(( '$(${PUSH})' ))`,
  "a legacy arithmetic expansion in an assignment": `x=$[ '$(${PUSH})' ]`,
  "text on both sides of the quotes": `echo $(( 1 + '$(${PUSH})' + 2 ))`,
  "an arithmetic command after a list": `true; (( x = '$(${PUSH})' ))`,
  "an arithmetic condition": `if (( '$(${PUSH})' )); then :; fi`,
  "an arithmetic loop condition": `while (( '$(${PUSH})' )); do break; done`,
  "a parameter default inside the quotes": `echo $(( '\${y:-$(${PUSH})}' ))`,
  "an arithmetic expansion in a parameter default": `echo \${x:-$(( '$(${PUSH})' ))}`,
  "two quoted pieces": `echo $(( 'a' + '$(${PUSH})' ))`,
  "a double parenthesis closing inside the quotes": `echo $(( ' )) $(${PUSH}) ' ))`,
  "a double quoted string around single quotes in a parameter default": `echo \${x:-"'$(${PUSH})'"}`,
};

const COMMENT_HOLDS_A_PARENTHESIS = {
  "a heredoc body": `cat <<EOF\n$(echo hi # )\n${PUSH})\nEOF`,
  "a double quoted string": `echo "$(echo hi # )\n${PUSH})"`,
  "a comment after a semicolon": `echo "$(echo hi;# )\n${PUSH})"`,
  "a comment at the start": `echo "$(# )\n${PUSH})"`,
  "a comment after a heredoc inside": `echo "$(cat <<X\nbody\nX\n# )\n${PUSH})"`,
  "a nested substitution": `echo "$(echo $(echo # ) \n) \n${PUSH})"`,
  "no space after the hash": `cat <<EOF\n$(echo hi #)\n${PUSH})\nEOF`,
  "a comment after a pipe": `echo "$(echo hi |# )\ncat\n${PUSH})"`,
  "a comment after a closing parenthesis": `echo "$( (echo hi)# )\n${PUSH})"`,
  "a comment in a here string": `cat <<< "$(echo hi # )\n${PUSH})"`,
};

const CONTINUATION_BETWEEN_DOLLAR_AND_PAREN = {
  "a double quoted string": `echo "$\\\n(${PUSH})"`,
  "two continuations": `echo "$\\\n\\\n(${PUSH})"`,
  "a substitution that holds the string": `echo $(echo "$\\\n(${PUSH})")`,
  "a parameter default": `echo \${x:-$\\\n(${PUSH})}`,
  "a parameter default in double quotes": `echo "\${x:-$\\\n(${PUSH})}"`,
  "an assignment": `x="$\\\n(${PUSH})"`,
  "a here string": `cat <<< "$\\\n(${PUSH})"`,
  "words on both sides": `echo "a $\\\n(${PUSH}) b"`,
};

const SPLIT_DIFFERENTLY_BY_SHELLS = {
  "a quoted parenthesis that zsh reads as a subshell": `echo $(( ')' ; ${PUSH} ; ': ' ))`,
  "the same in an arithmetic command": `(( ')' ; ${PUSH} ; ': ' ))`,
  "a continuation that only bash joins, with quotes inside": `echo "$\\\n(echo "; ${PUSH}; echo ")"`,
  "a comment that only newer shells skip, with a quote in it": `echo "$(echo hi;# it's\n${PUSH}\n)"`,
  "a legacy arithmetic whose close a quote hides": `echo $[ ']' ; ${PUSH} ; ']' ]`,
};

const CONTINUATION_BETWEEN_DOLLAR_AND_BRACKET = {
  "a bare word": `echo $\\\n[ '$(${PUSH})' ]`,
  "two continuations": `echo $\\\n\\\n[ '$(${PUSH})' ]`,
  "a double quoted string": `echo "$\\\n[ 1 + $(${PUSH}) ]"`,
};

const CASE_PATTERN_PARENTHESIS = {
  "a double quoted substitution": `echo "$(case x in x) ${PUSH};; esac)"`,
  "an unquoted substitution": `echo $(case x in x) ${PUSH};; esac)`,
  "an assignment": `x=$(case x in x) ${PUSH};; esac)`,
  "after a semicolon": `echo "$(echo a; case x in x) ${PUSH};; esac)"`,
  "after a line continuation": `echo "$(\\\ncase x in x) ${PUSH};; esac)"`,
  "a nested substitution": `echo $(echo $(case x in x) ${PUSH};; esac))`,
  "a process substitution": `cat <(case x in x) ${PUSH};; esac)`,
  "an output process substitution": `echo hi > >(case x in x) ${PUSH};; esac)`,
  "a heredoc body": `cat <<EOF\n$(case x in x) ${PUSH};; esac)\nEOF`,
};

const STAYS_ALLOWED = {
  "a single quoted substitution": `echo '$(${PUSH})'`,
  "plain arithmetic": "echo $(( 1 + 1 ))",
  "an arithmetic command": "(( x = 1 + 2 ))",
  "quoted text only in arithmetic": "echo $(( 'a' + 1 )) done",
  "a shift in arithmetic": "(( x = 1 << 2 ))",
  "a hash inside a word": `echo "$(echo a#b)"\nls`,
  "the argument count": 'echo "$(echo $#)"',
  "a parameter length": 'echo "$(echo ${#x})"',
  "a quoted hash": `echo "$(echo '#' ')')"`,
  "an escaped hash": 'echo "$(echo \\# )"',
  "a comment that ends before the close": 'echo "$(echo hi # note\n)" done',
  "push words after a comment inside a heredoc": `cat <<EOF\n$(echo hi # \n) ${PUSH} \nEOF`,
  "a single quoted continuation": `echo '$\\\n(${PUSH})'`,
  "an escaped backslash before the newline": `echo "$\\\\\n(${PUSH})"`,
  "an apostrophe in a comment of a harmless substitution": "x=$(\n# it's here\ndate\n)\nls",
  "a parenthesis in a comment of a harmless substitution": 'x=$(\n# find (the) date\ndate\n)\nls',
  "a harmless case statement in a substitution": 'echo "$(case x in x) echo hi;; esac)"',
  "the word case as an argument": 'echo "$(echo case x)"',
  "a single quoted case statement": `echo '$(case x in x) ${PUSH};; esac)'`,
  "a hash inside a word before a push that is only text": `echo "$(echo a#b)"; echo ${PUSH}`,
  "the argument count before a push that is only text": `echo "$(echo $#)"; echo ${PUSH}`,
};

test("a substitution that single quotes in arithmetic text seem to hide is judged on every client", async (t) => {
  await onEveryClient(t, SINGLE_QUOTES_IN_ARITHMETIC, refused);
});

test("a command after a parenthesis in a comment inside a substitution is judged on every client", async (t) => {
  await onEveryClient(t, COMMENT_HOLDS_A_PARENTHESIS, refused);
});

test("a substitution opened across a line continuation in double quotes is judged on every client", async (t) => {
  await onEveryClient(t, CONTINUATION_BETWEEN_DOLLAR_AND_PAREN, refused);
});

test("a form that bash and zsh split differently is never allowed on any client", async (t) => {
  await onEveryClient(t, SPLIT_DIFFERENTLY_BY_SHELLS, refused);
});

test("text that only looks like these forms stays allowed on every client", async (t) => {
  await onEveryClient(t, STAYS_ALLOWED, allowed);
});

test("a substitution opened across a line continuation before a bracket is judged on every client", async (t) => {
  await onEveryClient(t, CONTINUATION_BETWEEN_DOLLAR_AND_BRACKET, refused);
});

test("a case pattern parenthesis never closes a substitution early on any client", async (t) => {
  await onEveryClient(t, CASE_PATTERN_PARENTHESIS, refused);
});
