import assert from "node:assert/strict";
import { test } from "node:test";
import { SOLO, mismatches, mismatchesPerAuthority } from "./lib/hardening-kit.mjs";

const SCRIPT = "/h/.claude/plugins/cache/calmer/calmer/1.0.0/skills/calmer/scripts/calmer.mjs";

const OTHER_NAMES = [
  "node /tmp/calmer.mjs.bak pr read 7",
  "node /tmp/calmer.x pr read 7",
  "node /h/work/repo/calmer.mjs.old config show",
  "node ./calmer.js pr read 7",
  "node calmer.mjs~ pr read 7",
  "node --no-warnings /tmp/calmer.cjs pr read 7",
];

test("C87: only a script named calmer.mjs can be the Calmer CLI, and a file with any other name that starts with calmer is an ordinary script that asks", async () => {
  assert.deepEqual(await mismatchesPerAuthority(OTHER_NAMES, "ask", SOLO), []);
});

test("C87: the real calmer.mjs below the plugin root still passes for a read", async () => {
  assert.deepEqual(await mismatches([`node ${SCRIPT} pr read 7`], "pass", SOLO), []);
});
