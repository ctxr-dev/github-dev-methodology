import assert from "node:assert/strict";
import { test } from "node:test";
import { mismatches } from "./lib/wrapper-hook-kit.mjs";

const HELD = "unreadable-call";
const PAST_THE_LIMIT = "nine nested wrappers";
const RUN = "(".repeat(60000);
const SETTINGS = "~/.claude/settings.json";

const SHAPES = {
  "a run of parentheses that trips the scan budget": (call) => `${call}\n${RUN}`,
  "ten nested arithmetic expansions": (call) => `echo ${"$(( ".repeat(10)}$(${call})${" ))".repeat(10)}`,
  "a case statement in a substitution": (call) => `echo $(case x in x) ${call};; esac)`,
  [PAST_THE_LIMIT]: (call) => `${"env ".repeat(9)}${call}`,
};

const OUTSIDE_THE_CASE = ["a run of parentheses that trips the scan budget", "ten nested arithmetic expansions", PAST_THE_LIMIT];

const SPELLINGS = {
  "a variable inside the program": "E=; g${E}h pr merge 12",
  "an empty substitution inside the program": "g$()h pr merge 12",
  "a backtick inside the program": "g`:`h pr merge 12",
  "a variable for the separators": "gh${IFS}pr${IFS}merge${IFS}12",
  "a bracket inside the program": "/p/g[h] pr merge 12",
  "a question mark inside the program": "/p/g? pr merge 12",
  "a brace list": "{gh,pr,merge} 12",
  "a substitution for the program": "$(echo gh) pr merge 12",
  "a variable for the verb": "gh pr ${V} 12",
  "a glob inside the verb": "gh pr mer* 12",
  "a variable inside the git verb": "git pu${S} origin feat/x",
  "a global option between the program and the verb": "g[h] -R o/r pr merge 12",
  "a program that could be gh and no verb": "g[h] --version",
};

const CONTROLS = ["git status", "gh pr list", "timeout --bogus 5 git status", "ls", "npm test"];
const READABLE_CONTROLS = [...CONTROLS, "ls .", "ls $A $B"];

const PATH_WRITERS = [`tee ${SETTINGS} </dev/null`, `rm ${SETTINGS}`, `echo hi > $HOME/.claude/settings.json`, `cat \${HOME}/.claude/settings.json`, `tee "$ROOT/.claude/settings.json"`, "tee ~/.claude/set*", "cd ~/.claude && tee settings.json </dev/null", "cd ~/.claude; rm settings.json", "cd ~ && cd .claude && tee settings.json </dev/null"];
const OTHER_RULE = {
  "nine nested wrappers: a variable inside the program": "variable-command",
  "nine nested wrappers: echo hi > $HOME/.claude/settings.json": "policy-files",
};

function rows(shapes, commands, rule) {
  const table = {};
  for (const shape of shapes) for (const [name, command] of commands) table[`${shape}: ${name}`] = [SHAPES[shape](command), OTHER_RULE[`${shape}: ${name}`] ?? rule];
  return table;
}

test("an unreadable call that spells a locked program or verb through an expansion or a glob is held on every client", async (t) => {
  const table = rows(Object.keys(SHAPES), Object.entries(SPELLINGS), HELD);
  assert.deepEqual(await mismatches(t, table), []);
});

test("a depth-exceeded call that hides the program behind a glob or an env -S space escape is held on every client", async (t) => {
  const table = rows(["nine nested wrappers"], [["a bracket", "/p/g[h] pr merge 12"], ["a question mark", "/p/g? pr merge 12"], ["an env -S space escape", "env -S 'gh\\_pr\\_merge\\_12'"]], HELD);
  assert.deepEqual(await mismatches(t, table), []);
});

test("an unreadable call that names a protected path, however it is spelled, is held on every client", async (t) => {
  const table = rows(OUTSIDE_THE_CASE, PATH_WRITERS.map((command) => [command, command]), HELD);
  assert.deepEqual(await mismatches(t, table), []);
});

test("an unreadable call that holds no lock and no protected path still runs on every client", async (t) => {
  const readable = Object.keys(SHAPES).filter((shape) => shape !== PAST_THE_LIMIT);
  const table = { ...rows(readable, READABLE_CONTROLS.map((command) => [command, command]), null), ...rows([PAST_THE_LIMIT], [["ls", "ls"], ["ls .", "ls ."]], null) };
  assert.deepEqual(await mismatches(t, table), []);
});

test("a call past the wrapper depth limit that names a locked program in a plain spelling stays held on every client", async (t) => {
  const table = rows([PAST_THE_LIMIT], ["git status", "gh pr list", "timeout --bogus 5 git status", "npm test"].map((command) => [command, command]), HELD);
  assert.deepEqual(await mismatches(t, table), []);
});
