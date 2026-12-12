import assert from "node:assert/strict";
import { test } from "node:test";
import { seedOverride } from "../outcomes/lib/seed-override.mjs";
import { baseSnapshot, PEOPLE, POLICY, REVIEWERS } from "../outcomes/lib/world.mjs";
import { makeEnv } from "../worktrees/lib/env.mjs";
import { load } from "./lib/paths.mjs";

const { run: runStatus } = await load("commands/status.mjs");
const { run: runWork } = await load("commands/work.mjs");

const output = { line: async () => {}, lines: async () => {}, errorLine: async () => {}, json: async () => {} };
const PR = "github.com/acme/widgets#12";
const gate = { "review-bot": REVIEWERS["bot-gate"] };
const botThread = { id: "T9", author: PEOPLE.bot, resolved: false, outdated: false, lastAuthor: PEOPLE.octo, commenters: [PEOPLE.bot, PEOPLE.octo], severity: "top" };

async function worldOf(t) {
  const env = makeEnv(t);
  const worked = await runWork(["ABC-1", "--branch", "feat/abc-one"], { output, runtime: env.runtime() });
  assert.equal(worked.exit, 0, worked.lines?.join("\n"));
  const evidence = { pullFor: async () => ({ state: "open", number: 12 }) };
  const snapshot = { ...baseSnapshot(), reviews: [], threads: [botThread] };
  const changeHost = { snapshot: async () => snapshot };
  const statusOf = async () => runStatus([], { output, changeHost, reviewers: gate, policy: POLICY, runtime: env.runtime(undefined, { evidence }) });
  return { env, statusOf };
}

const rowsOf = (result) => Object.values(result.data).flat().filter((row) => row.key === "ABC-1");

test("status judges a pull request with the overrides logged for it, so an overridden gate thread no longer blocks the row", async (t) => {
  const { env, statusOf } = await worldOf(t);
  const before = rowsOf(await statusOf());
  assert.deepEqual(before.map((row) => [row.group, row.state, row.reason]), [["waiting", "waiting", "changes_requested"]]);
  await seedOverride({ atomic: env.atomic, home: env.home, pr: PR, thread: "T9", who: "octo", at: "2026-12-01T05:00:00.000Z" });
  const after = rowsOf(await statusOf());
  assert.deepEqual(after.map((row) => [row.group, row.state, row.reason]), [["needs_you", "ready", "all_green"]]);
});

test("status leaves a row alone when the override was logged for another pull request", async (t) => {
  const { env, statusOf } = await worldOf(t);
  const before = rowsOf(await statusOf());
  await seedOverride({ atomic: env.atomic, home: env.home, pr: "github.com/acme/widgets#99", thread: "T9", who: "octo", at: "2026-12-01T05:00:00.000Z" });
  assert.deepEqual(rowsOf(await statusOf()), before);
});
