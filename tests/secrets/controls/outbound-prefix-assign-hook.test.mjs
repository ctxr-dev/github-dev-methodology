import assert from "node:assert/strict";
import { test } from "node:test";
import { hookWorld, judge } from "../../launcher/lib/hook-world.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { CLEAN_FORMS, SECRET_FORMS } from "./prefix-assign-forms.mjs";

const ruleOf = (answer) => /^([a-z0-9-]+):/.exec(answer.r ?? "")?.[1] ?? null;

test("a seeded token in a prefix assignment of a send or publish call is denied as a secret on Claude and Codex", async (t) => {
  const world = await hookWorld(t);
  for (const client of ["claude", "codex"]) {
    for (const command of SECRET_FORMS) {
      const answer = await judge(world, client, command);
      assert.equal(answer.d, "deny", `${client}: ${command}: ${answer.r}`);
      assert.equal(ruleOf(answer), "send-secret", `${client}: ${command}: ${answer.r}`);
      assert.ok(!String(answer.r).includes(SEED), command);
    }
  }
});

test("a clean prefix assignment in front of a send or publish call is not stopped by the scan", async (t) => {
  const world = await hookWorld(t);
  for (const command of CLEAN_FORMS) {
    const answer = await judge(world, "claude", command);
    assert.notEqual(ruleOf(answer), "send-secret", `${command}: ${answer.r}`);
  }
});
