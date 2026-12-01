import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CONTRACT_VALIDATORS } from "../../plugins/calmer/skills/calmer/scripts/commands/validate-release/core-seams.mjs";
import { compileSchema } from "../../plugins/calmer/skills/calmer/scripts/core/data.mjs";
import { REVIEW_REASONS } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { REPO_ROOT } from "./lib/tmp.mjs";

const FOLDER = join(REPO_ROOT, "tests/fixtures/contracts");
const readJson = (...parts) => JSON.parse(readFileSync(join(FOLDER, ...parts), "utf8"));
const index = readJson("index.json");
const entry = (name) => index.payloads.find((payload) => payload.name === name);

function golden(name) {
  const file = entry(name).golden;
  const text = readFileSync(join(FOLDER, file), "utf8");
  return file.endsWith(".jsonl") ? text.split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [JSON.parse(text)];
}

function problemsOf(name, value) {
  const { schema, validator } = entry(name);
  const checks = [...(schema === undefined ? [] : [compileSchema(readJson("schemas", schema))]), ...(validator === undefined ? [] : [CONTRACT_VALIDATORS[validator]])];
  return checks.flatMap((check) => check(value));
}

function mutate(value, path, change) {
  const copy = structuredClone(value);
  const keys = path.split(".");
  const last = keys.pop();
  change(keys.reduce((node, key) => node[key], copy), last);
  return copy;
}

const drop = (value, path) => mutate(value, path, (holder, key) => delete holder[key]);
const set = (value, path, to) => mutate(value, path, (holder, key) => { holder[key] = to; });

const FROZEN_BY_THE_REQUIREMENT = [
  "status", "events-seed", "preview-config", "preview-pr-round", "preview-contribute-send", "preview-cleanup",
  "init-menu", "init-questions", "init-answers", "doctor",
  "masking-contract", "manifest", "secrets-allow", "scan-block-record", "scan-push-record",
  "enums", "reasons", "person", "snapshot", "attention-input", "attention-output", "plan-rerequests", "upstream",
];

const CASES = [
  ["status", "data.needs_you.0.needs_you", "data.needs_you[0].needs_you is missing", "data.waiting.0.group", "later", "data.waiting[0].group must be one of needs_you, waiting, holds_lease, done, foreign"],
  ["events-seed", "reason", "reason is missing", "event", "state", "event must be one of ci, review, ready, queue, merged, closed, handoff"],
  ["init-menu", "data.categories.0.mark", "data.categories[0].mark is missing", "data.categories.0.mark", "inherited", "data.categories[0].mark must match"],
  ["init-questions", "data.questions.0.options", "data.questions[0].options is missing", "data.questions.0.options.1.id", "Flexible task tree", "data.questions[0].options[1].id must match"],
  ["init-answers", "answers", "answers is missing", "answers.0.option", "Flexible task tree", "answers[0].option must match"],
  ["doctor", "data.checks.0.level", "data.checks[0].level is missing", "data.checks.0.level", "red", "data.checks[0].level must be one of ok, warn, fail"],
  ["manifest", "datasetSha256", "datasetSha256 is missing", "sources.0.spdx", "AGPL-3.0", "sources[0].spdx must be one of MIT, Apache-2.0"],
  ["secrets-allow", "entries", "entries is missing", "v", 3, "v must be 2"],
  ["scan-block-record", "salt", "salt is missing", "v", 1, "v must be 2"],
  ["scan-push-record", "epoch", "epoch is missing", "cleared", "no", "cleared must be a boolean"],
  ["attention-input", "pollState", "pollState is missing", "authority", "auto", "authority must be one of ask, never, scoped"],
  ["attention-output", "exit", "exit is missing", "verdict", "wait", "verdict must be one of ready, agent, you, waiting, done"],
  ["plan-rerequests", "example.result", "example.result is missing", "example.outcomes.0.state", "red", "example.outcomes[0].state must be one of pending, green, red_blocking"],
];

for (const [name, dropPath, droppedMessage, wrongPath, wrongValue, wrongMessage] of CASES) {
  test(`${name}: the golden validates, a missing required field and a wrong value are named`, () => {
    const [good] = golden(name);
    assert.deepEqual(problemsOf(name, good), []);
    assert.ok(problemsOf(name, drop(good, dropPath)).some((problem) => problem.includes(droppedMessage)), droppedMessage);
    assert.ok(problemsOf(name, set(good, wrongPath, wrongValue)).some((problem) => problem.includes(wrongMessage)), wrongMessage);
  });
}

test("every payload that the output requirement names has an entry, a golden file and a checker", () => {
  for (const name of FROZEN_BY_THE_REQUIREMENT) {
    const found = entry(name);
    assert.ok(found !== undefined, `${name} is not in index.json`);
    assert.ok(existsSync(join(FOLDER, found.golden)), `${name}: golden file`);
    assert.ok(found.schema !== undefined || found.validator in CONTRACT_VALIDATORS, `${name}: schema or validator`);
  }
});

test("the new payloads that are flat JSON name a schema file in the schemas folder", () => {
  for (const name of ["status", "events-seed", "init-menu", "init-questions", "init-answers", "doctor", "manifest", "secrets-allow", "scan-block-record", "scan-push-record", "attention-input", "attention-output", "plan-rerequests"]) {
    assert.ok(entry(name).schema?.endsWith(".schema.json"), name);
    assert.ok(existsSync(join(FOLDER, "schemas", entry(name).schema)), name);
  }
});

test("the reason enum has 23 values from all_green to maintainers, none of them the removed review_wait_long", () => {
  const { count, values } = golden("reasons")[0];
  assert.equal(count, 23);
  assert.deepEqual(values, [...REVIEW_REASONS]);
  assert.equal(new Set(values).size, 23);
  assert.equal(values[0], "all_green");
  assert.equal(values.at(-1), "maintainers");
  assert.ok(!values.includes("review_wait_long"));
  for (const word of ["scoped_wait", "queued", "left_queue", "round_cap_ci", "round_cap_review", "approval_stale", "check_action_required", "draft", "approval_required", "blocked_by_rules", "maintainers", "ci_running", "review_pending", "review_skipped", "reviewer_timeout", "changes_requested"]) assert.ok(values.includes(word), word);
});

test("every schema that holds a reason carries the same 23 values as the frozen list", () => {
  const holders = [
    readJson("schemas", entry("events-seed").schema).properties.reason.enum,
    readJson("schemas", entry("attention-output").schema).properties.reason.enum,
    readJson("schemas", entry("status").schema).$defs.row.properties.reason.enum,
    readJson("schemas", entry("attention-output").schema).$defs.outcome.properties.reason.enum,
  ];
  for (const list of holders) assert.deepEqual(list.filter((value) => value !== null), [...REVIEW_REASONS]);
});

test("the events seed is one line per frozen event in the watch line shape: no verdict, no exit, no at", () => {
  const lines = golden("events-seed");
  assert.deepEqual(lines.map((line) => line.event), ["ci", "review", "ready", "queue", "merged", "closed", "handoff"]);
  for (const line of lines) assert.deepEqual(Object.keys(line).sort(), ["event", "needs_you", "pr", "proto", "reason", "repo", "sha", "ts"]);
  assert.equal(lines.find((line) => line.event === "handoff").needs_you, true);
  assert.equal(lines.find((line) => line.event === "ready").reason, "all_green");
  assert.equal(lines.find((line) => line.event === "queue").reason, "queued");
});

test("the status golden holds one row per group and each row sits under its own group", () => {
  const { data } = golden("status")[0];
  assert.deepEqual(Object.keys(data), ["needs_you", "waiting", "holds_lease", "done", "foreign"]);
  for (const [group, rows] of Object.entries(data)) {
    assert.equal(rows.length, 1, group);
    assert.equal(rows[0].group, group);
  }
  assert.deepEqual(data.foreign[0].pr, null);
  assert.equal(data.needs_you[0].needs_you, true);
});

test("a status row with a column that the schema does not know still validates", () => {
  const [good] = golden("status");
  assert.deepEqual(problemsOf("status", set(good, "data.waiting.0.colour", "blue")), []);
});

test("the attention output lists an advisory outcome without changing the verdict, and the plan returns three login lists", () => {
  const [output] = golden("attention-output");
  assert.ok(output.outcomes.some((outcome) => outcome.state === "red_advisory"));
  assert.equal(output.verdict, "you");
  assert.equal(output.needs_you, true);
  assert.equal(output.exit, 4);
  const [plan] = golden("plan-rerequests");
  assert.equal(plan.signature, "planRerequests(snapshot, outcomes, policy)");
  assert.deepEqual(Object.keys(plan.example.result).sort(), ["botLogins", "teamSlugs", "userLogins"]);
});

test("an embedded snapshot or person that breaks the frozen model is named through the code checkers", () => {
  const [input] = golden("attention-input");
  assert.ok(problemsOf("attention-input", drop(input, "snapshot.headPushedAt")).includes("headPushedAt is missing"));
  const [output] = golden("attention-output");
  assert.ok(problemsOf("attention-output", drop(output, "who.0.kind")).some((problem) => problem.includes("who[0].kind")));
  const [plan] = golden("plan-rerequests");
  assert.ok(problemsOf("plan-rerequests", drop(plan, "example.snapshot.viewerPermission")).includes("viewerPermission is missing"));
});

test("the integrity fields of the block record and the push record are flagged in their schemas", () => {
  const flagged = (name) => Object.entries(readJson("schemas", entry(name).schema).properties).filter(([, rule]) => rule.integrity === true).map(([key]) => key).sort();
  assert.deepEqual(flagged("scan-push-record"), ["cleared", "epoch", "id", "mac", "tips"]);
  assert.deepEqual(flagged("scan-block-record"), ["id", "mac", "salt"]);
  assert.deepEqual(compileSchema({ type: "string", integrity: true })("x"), []);
});
