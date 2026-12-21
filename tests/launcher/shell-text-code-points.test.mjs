import assert from "node:assert/strict";
import { test } from "node:test";
import { SHELL_TEXT_LIMIT } from "../../plugins/calmer/skills/calmer/scripts/clients/limits.mjs";
import { hookWorld, judge } from "./lib/hook-world.mjs";

const EMOJI = "\u{1F600}";
const textOf = (units, fill) => `echo ${fill.repeat(units - 5)}`;
const refused = (answer) => /too large to check/.test(String(answer?.r ?? ""));

test("a shell text of exactly 65,536 characters is judged even when each character takes two UTF-16 units", async (t) => {
  const world = await hookWorld(t);
  const command = `echo ${EMOJI.repeat(SHELL_TEXT_LIMIT - 5)}`;
  assert.equal([...command].length, SHELL_TEXT_LIMIT);
  assert.ok(command.length > SHELL_TEXT_LIMIT);
  for (const client of ["claude", "codex"]) assert.equal(refused(await judge(world, client, command)), false, client);
});

test("a shell text of 65,537 characters is too large to check on every client, in emoji or in ASCII", async (t) => {
  const world = await hookWorld(t);
  const emoji = `echo ${EMOJI.repeat(SHELL_TEXT_LIMIT - 4)}`;
  assert.equal([...emoji].length, SHELL_TEXT_LIMIT + 1);
  for (const command of [emoji, textOf(SHELL_TEXT_LIMIT + 1, "a")]) {
    for (const client of ["claude", "codex"]) assert.equal(refused(await judge(world, client, command)), true, client);
  }
  assert.equal(refused(await judge(world, "claude", textOf(SHELL_TEXT_LIMIT, "a"))), false);
});
