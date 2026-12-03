import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createMasker } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { MIN_RULES } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/rules-core.mjs";
import { joinExample } from "../../tools/secrets/rules.mjs";

const DATA = new URL("../../../plugins/calmer/skills/calmer/assets/data/secrets/", import.meta.url);
const SHARDS = new URL("shards/", DATA);
const SHIPPED = readdirSync(SHARDS)
  .sort()
  .flatMap((name) => readFileSync(new URL(name, SHARDS), "utf8").split("\n").filter((line) => line !== "").map((line) => JSON.parse(line)));

test("every shipped example is a pair of two parts that joins into a match of its own rule", () => {
  for (const rule of SHIPPED) {
    assert.ok(rule.examples.length > 0, rule.id);
    for (const example of rule.examples) {
      assert.ok(Array.isArray(example) && example.length === 2 && example.every((part) => part !== ""), rule.id);
      assert.ok(new RegExp(rule.regex, rule.flags).test(joinExample(example)), rule.id);
    }
  }
});

test("no part of a shipped example is a contiguous secret to the shipped rules", async () => {
  const masker = createMasker({ dataDir: fileURLToPath(DATA), env: {}, minRules: MIN_RULES, requireManifest: true });
  try {
    for (const rule of SHIPPED) {
      for (const part of rule.examples.flat()) {
        for (const profile of ["block", "mask"]) assert.deepEqual((await masker.scan(part, { profile })).hits, [], `${rule.id} ${profile}`);
      }
    }
  } finally {
    masker.close();
  }
});
