import assert from "node:assert/strict";
import { test } from "node:test";
import { HIDDEN, mismatches } from "./lib/wrapper-hook-kit.mjs";

const HELD = "unreadable-call";
const MERGE = "pr merge 12 --squash";
const RUN = "(".repeat(20000);

const SPELLINGS = {
  plain: (name) => name,
  "single quotes": (name) => `'${name}'`,
  "double quotes": (name) => `"${name}"`,
  "an empty pair of quotes inside": (name) => `${name[0]}''${name.slice(1)}`,
  "a backslash": (name) => `\\${name}`,
  "a backslash and a newline inside": (name) => `${name[0]}\\\n${name.slice(1)}`,
  "an absolute path": (name) => `/usr/local/bin/${name}`,
  "a relative path": (name) => `./${name}`,
  capitals: (name) => name.toUpperCase(),
  "an absolute path in capitals": (name) => `/usr/local/bin/${name.toUpperCase()}`,
  "a quoted path": (name) => `'/usr/local/bin/${name}'`,
};

const SHAPES = {
  "nine nested arithmetic expansions": (call) => `echo ${"$(( 0 * ".repeat(9)}$(${call}; echo 1)${" ))".repeat(9)}`,
  "a case statement in a substitution": (call) => `echo $(case x in x) ${call};; esac)`,
  "a run of parentheses that trips the scan budget": (call) => `${call}\necho ${RUN}`,
};

const BUDGET_SHAPE = "a run of parentheses that trips the scan budget";
const BUDGET_SPELLINGS = ["single quotes", "an absolute path", "capitals", "a backslash and a newline inside"];

function spelledRows(program, rest, rule, only = null) {
  const rows = {};
  for (const [shapeName, shape] of Object.entries(SHAPES)) {
    for (const [spelling, spell] of Object.entries(SPELLINGS)) {
      if (shapeName === BUDGET_SHAPE && !BUDGET_SPELLINGS.includes(spelling)) continue;
      if (only !== null && !only.includes(spelling)) continue;
      rows[`${shapeName}: ${program} ${rest} in ${spelling}`] = [shape(`${spell(program)} ${rest}`), rule];
    }
  }
  return rows;
}

const FREE_ROWS = {
  ...Object.fromEntries(Object.entries(SHAPES).map(([name, shape]) => [`${name}: a call that no lock covers`, [shape("ls -la"), null]])),
  "a quote that never closes after echo": ["echo 'unbalanced && ls", null],
  "a word that holds a program name inside a longer word": ["echo ghost digh mygit sigh.txt 'unbalanced", null],
  "a case statement in a substitution that runs echo": ["echo $(case x in x) echo hello;; esac)", null],
};

const OTHER_SPELLINGS = ["single quotes", "an absolute path", "capitals"];

test("R6-AU-3, R6-AU-4, R6-AU-5: a call that cannot be read is held when it holds gh in quotes, with a backslash, with a path or in capitals, on Claude, Codex and OMP", async (t) => {
  assert.deepEqual(await mismatches(t, spelledRows("gh", MERGE, HELD)), []);
});

test("R6-AU-3, R6-AU-4, R6-AU-5: a call that cannot be read is held when it holds git or curl in another spelling, on Claude, Codex and OMP", async (t) => {
  assert.deepEqual(await mismatches(t, { ...spelledRows("git", "push origin feat/x", HIDDEN, OTHER_SPELLINGS), ...spelledRows("curl", "https://example.com", HELD, OTHER_SPELLINGS) }), []);
});

test("R4-AU-2: a call that cannot be read and holds git status or gh pr list, which no lock covers, runs in any spelling, on Claude, Codex and OMP", async (t) => {
  assert.deepEqual(await mismatches(t, { ...spelledRows("git", "status", null, OTHER_SPELLINGS), ...spelledRows("gh", "pr list", null, OTHER_SPELLINGS) }), []);
});

test("R6-AU-3, R6-AU-4, R6-AU-5: a call that cannot be read and holds no word that a lock covers runs", async (t) => {
  assert.deepEqual(await mismatches(t, FREE_ROWS), []);
});
