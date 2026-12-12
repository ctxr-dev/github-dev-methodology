import assert from "node:assert/strict";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { SHELL_TEXT_LIMIT } from "../../plugins/calmer/skills/calmer/scripts/clients/limits.mjs";
import { allLocks, hookWorld } from "../launcher/lib/hook-world.mjs";
import { masker } from "../launcher/lib/secret-env.mjs";
import { spawnedAnswer, spawnedWorld } from "./lib/spawned-hook.mjs";

const CLIENTS = ["claude", "codex", "omp"];
const SHELL_TOOL = { claude: "Bash", codex: "Bash", omp: "bash" };
const MODE = { claude: "default", codex: "bypassPermissions", omp: "default" };
const SECONDS_LIMIT_MS = 2000;
const SIZES = [4096, SHELL_TEXT_LIMIT - 256];
const PUSH = "git push origin feat/z";

const refused = (answer) => answer.d !== "allow";
const allowed = (answer) => isDeepStrictEqual(answer, { d: "allow" });
const run = (size) => "(".repeat(size);
const lines = (size, unit) => unit.repeat(Math.floor(size / unit.length));

const RUNS = {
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
  "a run of square brackets": [(n) => `echo ${lines(n, "[")}`, allowed],
  "a run of braces before a push": [(n) => `echo ${lines(n, "{")}; ${PUSH}`, refused],
  "a run of nested quoted substitutions": [(n) => `echo ${lines(n, '"$(')}`, allowed],
  "a run of nested quoted substitutions before a push": [(n) => `echo ${lines(n, '"$(')}; ${PUSH}`, refused],
  "a run of backslashes before a push": [(n) => `echo ${lines(n, "\\")}; ${PUSH}`, refused],
  "a run of command substitutions in braces": [(n) => `echo ${lines(n, "${ ")}`, refused],
  "a run of command substitutions in braces before a push": [(n) => `echo ${lines(n, "${ ")}; ${PUSH}`, refused],
  "a run of value substitutions in braces": [(n) => `echo ${lines(n, "${|")}`, refused],
  "a run of value substitutions in braces before a push": [(n) => `echo ${lines(n, "${|")}; ${PUSH}`, refused],
};

const CONTROLS = {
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

function answerOf(world, client, command) {
  const { env } = world;
  const payload = { session_id: "sess-1", cwd: world.worktree, permission_mode: MODE[client], hook_event_name: "PreToolUse", tool_name: SHELL_TOOL[client], tool_input: { command }, tool_use_id: "call-1" };
  const ports = { account: env.home, home: env.home, exec: env.exec, now: () => env.clock.now, deadlineMs: 600_000, script: "/p/scripts/calmer.mjs", masker };
  return runHook({ client, event: "PreToolUse", payload, env: {}, ports });
}

async function timedAnswer(world, client, command) {
  const started = performance.now();
  const answer = await answerOf(world, client, command);
  return { answer, ms: performance.now() - started };
}

async function offendersOf(shapes, answerFor) {
  const offenders = [];
  for (const [name, [make, expected]] of Object.entries(shapes)) {
    for (const client of CLIENTS) {
      for (const size of SIZES) {
        const command = make(size);
        const { answer, ms } = await answerFor(client, command);
        if (!expected(answer) || ms >= SECONDS_LIMIT_MS) {
          offenders.push(`${client}: ${name} at ${command.length} chars -> ${JSON.stringify(answer).slice(0, 120)} in ${Math.round(ms)} ms`);
          break;
        }
      }
    }
  }
  return offenders;
}

test("D1157: a long run of parentheses and of other openers is judged in under two seconds with the right verdict on every client", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  assert.deepEqual(await offendersOf(RUNS, (client, command) => timedAnswer(world, client, command)), []);
});

test("D1157: balanced forms stay allowed and quick at the text limit on every client", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  assert.deepEqual(await offendersOf(CONTROLS, (client, command) => timedAnswer(world, client, command)), []);
});

test("D1157: the hook process answers the long runs and the balanced forms in under two seconds with the right verdict on every client", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const spawned = spawnedWorld(t, world);
  assert.deepEqual(await offendersOf({ ...RUNS, ...CONTROLS }, async (client, command) => spawnedAnswer(spawned, client, command)), []);
});
