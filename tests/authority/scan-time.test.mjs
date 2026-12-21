import assert from "node:assert/strict";
import { test } from "node:test";
import { SHELL_TEXT_LIMIT } from "../../plugins/calmer/skills/calmer/scripts/clients/limits.mjs";
import { SCAN_STEP_LIMIT } from "../../plugins/calmer/skills/calmer/scripts/core/authority/scan-budget.mjs";
import { allLocks, hookWorld } from "../launcher/lib/hook-world.mjs";
import { answerOf, measured, shown } from "./lib/hook-steps.mjs";
import { SHAPES, growsLinearly, holdsParenRun } from "./lib/scan-shapes.mjs";
import { spawnedAnswer, spawnedWorld } from "./lib/spawned-hook.mjs";

const CLIENTS = ["claude", "codex", "omp"];
const SMALL = 4096;
const LARGE = SHELL_TEXT_LIMIT - 256;
const UNWRAPS_PER_CALL = 6;
const STEP_CEILING = UNWRAPS_PER_CALL * (SCAN_STEP_LIMIT + SHELL_TEXT_LIMIT);

test("D1157: a run of parentheses stops at the step limit and every other shape stays under it and grows at most linearly from 4 KiB to the text limit, with the right verdict", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const offenders = [];
  for (const [name, [make, expected]] of Object.entries(SHAPES)) {
    const small = await measured(world, "claude", make(SMALL));
    const large = await measured(world, "claude", make(LARGE));
    for (const read of [small, large]) if (!expected(read.answer)) offenders.push(`${name} at ${read.length} chars -> ${shown(read.answer)}`);
    const stepNote = `${name}: ${small.steps} steps at ${small.length} chars, ${large.steps} steps at ${large.length} chars`;
    if (holdsParenRun(make)) {
      if (large.steps < SCAN_STEP_LIMIT || large.steps > STEP_CEILING) offenders.push(`${stepNote}, expected between the step limit and ${STEP_CEILING}`);
    } else if (large.trips > 0 || !growsLinearly(small, large)) offenders.push(`${stepNote}, expected no trip of the budget and linear growth`);
  }
  assert.deepEqual(offenders, []);
});

test("D1157: every shape gets the right verdict at the text limit on Codex and OMP", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const offenders = [];
  for (const [name, [make, expected]] of Object.entries(SHAPES)) {
    for (const client of ["codex", "omp"]) {
      const command = make(LARGE);
      const answer = await answerOf(world, client, command);
      if (!expected(answer)) offenders.push(`${client}: ${name} at ${command.length} chars -> ${shown(answer)}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test("D1157: the hook process gives the right verdict for every shape at the text limit, on one client per shape in turn, inside the hang guard", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const spawned = spawnedWorld(t, world);
  const offenders = [];
  Object.entries(SHAPES).forEach(([name, [make, expected]], index) => {
    const client = CLIENTS[index % CLIENTS.length];
    const command = make(LARGE);
    const answer = spawnedAnswer(spawned, client, command);
    if (!expected(answer)) offenders.push(`${client}: ${name} at ${command.length} chars -> ${shown(answer)}`);
  });
  assert.deepEqual(offenders, []);
});

test("D1157: the growth check passes a linear and a capped step count and fails a quadratic one", () => {
  const linear = (length) => ({ length, steps: 40 * length });
  const quadratic = (length) => ({ length, steps: length * length });
  const capped = (length) => ({ length, steps: SCAN_STEP_LIMIT });
  assert.equal(growsLinearly(linear(SMALL), linear(LARGE)), true);
  assert.equal(growsLinearly(capped(SMALL), capped(LARGE)), true);
  assert.equal(growsLinearly({ length: SMALL, steps: 0 }, { length: LARGE, steps: 0 }), true);
  assert.equal(growsLinearly(quadratic(SMALL), quadratic(LARGE)), false);
  assert.equal(growsLinearly(linear(SMALL), { length: LARGE, steps: 30 * 40 * LARGE }), false);
});
