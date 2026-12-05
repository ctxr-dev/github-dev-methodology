import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { makeEnv } from "../worktrees/lib/env.mjs";
import { SCRIPTS, load } from "./lib/paths.mjs";

const { readTextFile } = await load("core/status/text-file.mjs");

test("one reader refuses a folder and a file over 64 KB with the words its caller gives, and reads a small file", (t) => {
  const env = makeEnv(t);
  const big = join(env.base, "big.md");
  const small = join(env.base, "small.md");
  writeFileSync(big, "x".repeat(70 * 1024));
  writeFileSync(small, "hello");
  assert.throws(() => readTextFile(env.base, { tooLong: "too long here" }), /not a regular file/);
  assert.throws(() => readTextFile(big, { tooLong: "too long here" }), /^Error: too long here$/);
  assert.equal(readTextFile(small, { tooLong: "unused" }), "hello");
});

test("the brief file and the split task file are read by that one reader, so neither source checks sizes itself", () => {
  for (const path of ["core/context/pack.mjs", "commands/split.mjs"]) {
    assert.equal(readFileSync(join(SCRIPTS, path), "utf8").includes("statSync"), false, path);
  }
});
