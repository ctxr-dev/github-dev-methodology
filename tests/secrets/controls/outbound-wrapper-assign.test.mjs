import assert from "node:assert/strict";
import { test } from "node:test";
import { hookWorld, judge } from "../../launcher/lib/hook-world.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { ompSendWorld } from "./omp-send-world.mjs";
import { GH_SECRET_FORMS, WRAPPED_CLEAN_FORMS, WRAPPED_SECRET_FORMS } from "./wrapper-assign-forms.mjs";

const ruleOf = (answer) => /^([a-z0-9-]+):/.exec(answer.r ?? "")?.[1] ?? null;

test("a seeded token in an assignment in front of a wrapper word is denied as a secret on Claude and Codex", async (t) => {
  const world = await hookWorld(t);
  for (const client of ["claude", "codex"]) {
    for (const command of [...WRAPPED_SECRET_FORMS, ...GH_SECRET_FORMS]) {
      const answer = await judge(world, client, command);
      assert.equal(answer.d, "deny", `${client}: ${command}: ${answer.r}`);
      assert.equal(ruleOf(answer), "send-secret", `${client}: ${command}: ${answer.r}`);
      assert.ok(!String(answer.r).includes(SEED), command);
    }
  }
});

test("a seeded token in an assignment in front of a wrapper word is blocked on OMP without the token in the reason", async (t) => {
  const { call } = await ompSendWorld(t);
  for (const command of [...WRAPPED_SECRET_FORMS, ...GH_SECRET_FORMS]) {
    const verdict = await call(command);
    assert.equal(verdict?.block, true, command);
    assert.match(String(verdict.reason), /^send-secret:/, command);
    assert.ok(!String(verdict.reason).includes(SEED), command);
  }
});

test("a clean assignment in front of a wrapper word is not stopped by the secret scan on any client", async (t) => {
  const world = await hookWorld(t);
  const { call } = await ompSendWorld(t);
  for (const command of WRAPPED_CLEAN_FORMS) {
    for (const client of ["claude", "codex"]) {
      const answer = await judge(world, client, command);
      assert.notEqual(ruleOf(answer), "send-secret", `${client}: ${command}: ${answer.r}`);
    }
    const verdict = await call(command);
    assert.ok(!/^send-secret:/.test(String(verdict?.reason ?? "")), `${command}: ${verdict?.reason}`);
  }
});
