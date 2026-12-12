import assert from "node:assert/strict";
import { test } from "node:test";
import { mismatches } from "./lib/wrapper-hook-kit.mjs";
import { PLAIN_WORDS, READ_WHERE_NO_SHELL_RUNS, ZSH_RUNS } from "./lib/zsh-modifier-forms.mjs";

const TABLES = {
  "a lone dash, an equals command word and zpty that a real zsh runs are read like the command they start": ZSH_RUNS,
  "the same words are read where no tested shell runs them": READ_WHERE_NO_SHELL_RUNS,
  "words that only look like them stay allowed": PLAIN_WORDS,
};

for (const [title, table] of Object.entries(TABLES)) {
  test(`${title}, on claude, codex and omp`, async (t) => {
    assert.deepEqual(await mismatches(t, table), []);
  });
}
