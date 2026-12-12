import assert from "node:assert/strict";
import { test } from "node:test";
import { SHELL_TEXT_LIMIT } from "../../plugins/calmer/skills/calmer/scripts/clients/limits.mjs";
import { allLocks, hookWorld } from "../launcher/lib/hook-world.mjs";
import { measured, shown } from "./lib/hook-steps.mjs";
import { NEST_SHAPES, distinctArguments, distinctNest } from "./lib/nest-shapes.mjs";
import { allowed } from "./lib/scan-shapes.mjs";

const CLIENTS = ["claude", "codex", "omp"];
const SMALL = 4096;
const LARGE = SHELL_TEXT_LIMIT - 256;
const WORDS_CEILING = 64;

test("D1221: a nest of groups and a run of words are judged on their distinct words, so the text limit costs as many path judgments as 4 KiB and gets the same verdict on claude, codex and omp", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const offenders = [];
  for (const client of CLIENTS) {
    for (const [name, [make, expected]] of Object.entries(NEST_SHAPES)) {
      const small = await measured(world, client, make(SMALL));
      const large = await measured(world, client, make(LARGE));
      for (const read of [small, large]) if (!expected(read.answer)) offenders.push(`${client}: ${name} at ${read.length} chars -> ${shown(read.answer)}`);
      if (large.judgments > small.judgments || small.judgments > WORDS_CEILING) offenders.push(`${client}: ${name}: ${small.judgments} path judgments at ${small.length} chars, ${large.judgments} at ${large.length}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test("D1221: a nest of groups with a different word in every group is judged once per word and not once per word and unit", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const offenders = [];
  for (const client of CLIENTS) {
    for (const size of [SMALL, LARGE]) {
      const text = distinctNest(size);
      const read = await measured(world, client, text);
      const words = distinctArguments(text);
      if (!allowed(read.answer)) offenders.push(`${client}: ${read.length} chars -> ${shown(read.answer)}`);
      if (read.judgments < words || read.judgments > 2 * words + WORDS_CEILING) offenders.push(`${client}: ${read.judgments} path judgments for ${words} different words at ${read.length} chars`);
    }
  }
  assert.deepEqual(offenders, []);
});
