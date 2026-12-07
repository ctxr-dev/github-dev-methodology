import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { sizeVerdict } from "../../plugins/calmer/skills/calmer/scripts/core/size/verdict.mjs";
import { REPO } from "../tools/classify-operations.mjs";

const SIZE_DIR = join(REPO, "plugins/calmer/skills/calmer/scripts/core/size");
const BARE_EXIT = /\bexit\s*[:=][^,}]*\b\d+\b/;
const BIG = { lines: 5000, files: 80, excluded: 0, largest: [] };
const SMALL = { lines: 3, files: 1, excluded: 0, largest: [] };

test("the size step names its exit codes through EXIT and writes no bare number", () => {
  const bare = [];
  for (const name of readdirSync(SIZE_DIR).filter((entry) => entry.endsWith(".mjs"))) {
    readFileSync(join(SIZE_DIR, name), "utf8").split("\n").forEach((line, at) => {
      if (BARE_EXIT.test(line)) bare.push(`${name}:${at + 1}`);
    });
  }
  assert.deepEqual(bare, []);
});

test("the size verdict exits ok unless the mode is block and the change is over the loud limit, and then not ready", () => {
  assert.equal(sizeVerdict({ mode: "off", measured: BIG }).exit, EXIT.ok);
  assert.equal(sizeVerdict({ mode: "warn", measured: BIG }).exit, EXIT.ok);
  assert.equal(sizeVerdict({ mode: "block", measured: SMALL }).exit, EXIT.ok);
  assert.equal(sizeVerdict({ mode: "block", measured: BIG }).exit, EXIT.notReady);
});
