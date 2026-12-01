import assert from "node:assert/strict";
import { test } from "node:test";
import { load, readJson } from "./lib/paths.mjs";

const { GROUPS, GROUP_TITLES, groupOf, groupRows } = await load("core/status/groups.mjs");
const { ROW_FIELDS, statusRow } = await load("core/status/row.mjs");
const { compileSchema } = await load("core/data.mjs");

const schema = compileSchema(readJson("tests/fixtures/contracts/schemas/status.schema.json"));
const repo = "o/r";

test("the five groups come in the order of who must act next, with the titles of the spec", () => {
  assert.deepEqual(GROUPS, ["needs_you", "waiting", "holds_lease", "done", "foreign"]);
  assert.deepEqual(GROUPS.map((group) => GROUP_TITLES[group]), ["Needs you", "Waiting on CI or review", "Agent holds the lease", "Done and prune candidates", "Foreign worktrees"]);
});

test("the group follows the verdict and needs_you, and a row with no verdict stays with the agent", () => {
  const cases = [
    [{ state: "you", needs_you: true }, "needs_you"],
    [{ state: "ready", needs_you: true }, "needs_you"],
    [{ state: "ready", needs_you: false }, "holds_lease"],
    [{ state: "agent", needs_you: false }, "holds_lease"],
    [{ state: "waiting", needs_you: false }, "waiting"],
    [{ state: "done", needs_you: false }, "done"],
    [{ state: null, needs_you: false }, "holds_lease"],
  ];
  for (const [input, group] of cases) assert.equal(groupOf(input), group, JSON.stringify(input));
});

test("a row has exactly the ten frozen fields and takes state, reason, since and needs_you from the verdict", () => {
  const row = statusRow({ repo, key: "ENG-12", branch: "feat/eng-12", path: "/work/o-r/ENG-12", pr: 12, verdict: { verdict: "you", reason: "check_action_required", since: "2026-12-01T09:31:00.000Z", needs_you: true } });
  assert.deepEqual(Object.keys(row), ROW_FIELDS);
  assert.deepEqual(row, { group: "needs_you", repo, key: "ENG-12", branch: "feat/eng-12", path: "/work/o-r/ENG-12", pr: 12, state: "you", reason: "check_action_required", since: "2026-12-01T09:31:00.000Z", needs_you: true });
  assert.equal(Object.isFrozen(row), true);
});

test("a row with no pull request has null state and reason, keeps the given since and never needs you", () => {
  const row = statusRow({ repo, key: "ENG-9", branch: "feat/eng-9", path: "/work/o-r/ENG-9", since: "2026-12-01T08:00:00.000Z" });
  assert.deepEqual([row.group, row.pr, row.state, row.reason, row.since, row.needs_you], ["holds_lease", null, null, null, "2026-12-01T08:00:00.000Z", false]);
});

test("a foreign row is its own group with no key, no pull request and no verdict", () => {
  const row = statusRow({ repo, group: "foreign", path: "/work/o-r/other" });
  assert.deepEqual(row, { group: "foreign", repo, key: null, branch: null, path: "/work/o-r/other", pr: null, state: null, reason: null, since: null, needs_you: false });
});

test("rows in a group are oldest first, a row with no since comes last, and ties go by key", () => {
  const at = (key, since) => statusRow({ repo, key, since, verdict: { verdict: "you", reason: "ci_red", since, needs_you: true } });
  const grouped = groupRows([at("B", "2026-12-01T10:00:00.000Z"), at("A", "2026-12-01T09:00:00.000Z"), at("C", null), at("D", "2026-12-01T09:00:00.000Z")]);
  assert.deepEqual(grouped.needs_you.map((row) => row.key), ["A", "D", "B", "C"]);
  assert.deepEqual(Object.keys(grouped), GROUPS);
});

test("grouped rows pass the frozen status schema and a row without needs_you fails it by name", () => {
  const good = statusRow({ repo, key: "ENG-12", branch: "b", path: "/p", pr: 12, verdict: { verdict: "waiting", reason: "review_pending", since: "2026-12-01T09:31:00.000Z", needs_you: false } });
  assert.deepEqual(schema({ data: groupRows([good]) }), []);
  const { needs_you: dropped, ...broken } = good;
  assert.ok(dropped === false);
  const problems = schema({ data: { ...groupRows([]), waiting: [broken] } });
  assert.deepEqual(problems, ["data.waiting[0].needs_you is missing"]);
});
