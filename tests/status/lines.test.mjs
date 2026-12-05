import assert from "node:assert/strict";
import { test } from "node:test";
import { baseSnapshot, NOW as VERDICT_NOW, PEOPLE, POLICY, REVIEWERS } from "../outcomes/lib/world.mjs";
import { load, readJson } from "./lib/paths.mjs";

const { statusLines } = await load("core/status/lines.mjs");
const { buildStatus } = await load("core/status/build.mjs");
const { attention } = await load("core/attention.mjs");
const { GROUP_TITLES, GROUPS } = await load("core/status/groups.mjs");
const { checkPostedText, postedRules } = await load("core/posted-text.mjs");

const golden = readJson("tests/fixtures/contracts/status.json").data;
const style = readJson("plugins/calmer/skills/calmer/assets/posted/style.json");
const comment = postedRules(style, "comment");
const NOW = Date.parse("2026-12-01T16:00:00.000Z");
const DAY = 86_400_000;
const empty = () => Object.fromEntries(GROUPS.map((group) => [group, []]));
const peopleOf = (...logins) => logins.map((login) => ({ login }));
const detailsOf = (data) => new Map([[data.waiting[0], { who: peopleOf("dana"), position: null }], [data.needs_you[0], { who: [], position: null }]]);

test("a healthy repo is one line that names the repo and says nothing needs anyone", () => {
  const lines = statusLines({ repo: "o/r", data: empty(), details: new Map(), now: NOW });
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^o\/r: /);
  assert.match(lines[0], /nothing/i);
});

test("the groups print in the order of the spec, and an empty group is left out", () => {
  const lines = statusLines({ repo: "o/r", data: golden, details: detailsOf(golden), now: NOW });
  const at = GROUPS.map((group) => lines.findIndex((line) => line.startsWith(GROUP_TITLES[group])));
  assert.ok(at.every((index) => index >= 0), at.join());
  assert.deepEqual([...at].sort((a, b) => a - b), at);
  const only = { ...empty(), done: golden.done };
  const partial = statusLines({ repo: "o/r", data: only, details: new Map(), now: NOW });
  assert.equal(partial.some((line) => line.startsWith(GROUP_TITLES.needs_you)), false);
  assert.equal(partial.some((line) => line.startsWith(GROUP_TITLES.done)), true);
});

test("every row line names its work, its pull request and the reason in plain words", () => {
  const lines = statusLines({ repo: "o/r", data: golden, details: detailsOf(golden), now: NOW });
  assert.ok(lines.some((line) => line.includes("ENG-12") && line.includes("pull request 12") && line.includes("A check is waiting for someone to approve its run.")));
  assert.ok(lines.some((line) => line.includes("ENG-14") && line.includes("asked for changes")));
  assert.ok(lines.some((line) => line.includes("ENG-11") && line.includes("Merged.")));
  assert.ok(lines.some((line) => line.includes("/work/o-r/other") && /did not start/.test(line)));
});

test("a wait prints as waiting 1.4 days on dana and is highlighted over one business day", () => {
  const since = new Date(Date.parse("2026-12-02T09:36:00.000Z") - 1.4 * DAY).toISOString();
  const data = { ...empty(), waiting: [{ ...golden.waiting[0], since }] };
  const details = new Map([[data.waiting[0], { who: peopleOf("dana"), position: null }]]);
  const lines = statusLines({ repo: "o/r", data, details, now: Date.parse("2026-12-02T09:36:00.000Z") });
  const line = lines.find((text) => text.includes("ENG-13"));
  assert.match(line, /long wait: waiting 1\.4 days on dana/);
});

test("a short wait is not highlighted, and a weekend is not counted as business time", () => {
  const short = new Date(NOW - 3 * 3_600_000).toISOString();
  const data = { ...empty(), waiting: [{ ...golden.waiting[0], since: short }] };
  const details = new Map([[data.waiting[0], { who: peopleOf("dana"), position: null }]]);
  const line = statusLines({ repo: "o/r", data, details, now: NOW }).find((text) => text.includes("ENG-13"));
  assert.match(line, /waiting 3\.0 hours on dana/);
  assert.equal(line.includes("long wait"), false);
  const friday = { ...empty(), waiting: [{ ...golden.waiting[0], since: "2026-12-04T18:00:00.000Z" }] };
  const weekend = statusLines({ repo: "o/r", data: friday, details: new Map([[friday.waiting[0], { who: peopleOf("dana"), position: null }]]), now: Date.parse("2026-12-07T08:00:00.000Z") }).find((text) => text.includes("ENG-13"));
  assert.match(weekend, /waiting 2\.6 days on dana/);
  assert.equal(weekend.includes("long wait"), false);
});

test("a row that nobody is asked about prints no wait and a queue row prints its position", () => {
  const queued = { ...golden.waiting[0], reason: "queued" };
  const data = { ...empty(), waiting: [queued] };
  const line = statusLines({ repo: "o/r", data, details: new Map([[queued, { who: [], position: 3 }]]), now: NOW }).find((text) => text.includes("ENG-13"));
  assert.match(line, /In the merge queue, position 3\./);
  assert.equal(line.includes("waiting "), false);
});

test("a reviewer that is not known by name reads as a reviewer and never leaves a raw placeholder", () => {
  const data = { ...empty(), waiting: [golden.waiting[0]] };
  const lines = statusLines({ repo: "o/r", data, details: new Map(), now: NOW });
  assert.equal(lines.some((line) => /[{}]/.test(line)), false);
  assert.ok(lines.some((line) => line.includes("a reviewer")));
});

test("a lease row with no pull request says that an agent works on it and that no pull request is open", () => {
  const row = { ...golden.holds_lease[0], pr: null, state: null, reason: null, since: "2026-12-01T08:00:00.000Z" };
  const line = statusLines({ repo: "o/r", data: { ...empty(), holds_lease: [row] }, details: new Map(), now: NOW }).find((text) => text.includes("ENG-14"));
  assert.match(line, /An agent is working on this and no pull request is open yet\./);
});

test("jargon never stands in a row line, and the lease title is explained by the line under it", () => {
  const lines = statusLines({ repo: "o/r", data: golden, details: detailsOf(golden), now: NOW });
  const rows = lines.filter((line) => line.startsWith("  ") && !line.startsWith("   "));
  for (const line of rows) assert.equal(/lease|verdict|attention|epoch|snapshot|enqueue|prune|chain|quarantine/i.test(line), false, line);
  const title = lines.findIndex((line) => line.startsWith(GROUP_TITLES.holds_lease));
  assert.match(lines[title + 1], /claimed/);
  assert.match(lines[title + 1], /lease/);
});

test("every row line and every group hint is a short note under the posted comment rules", async () => {
  const lines = statusLines({ repo: "o/r", data: golden, details: detailsOf(golden), now: NOW });
  const notes = lines.filter((text) => text.startsWith("  "));
  assert.equal(notes.length, 10);
  for (const line of notes) {
    const note = line.trim().replace(/^[A-Za-z0-9-]+, pull request \d+: /, "").replace(/^[A-Za-z0-9-]+: /, "").replace(/^\/\S+: /, "");
    const checked = await checkPostedText(note, comment, { repoUrl: "https://github.com/o/r", assertSendable: async () => {} });
    assert.deepEqual([checked.ok, checked.problems], [true, []], line);
  }
});

test("a path or a branch with terminal control characters is escaped and never printed raw", () => {
  const hostile = { ...golden.foreign[0], path: "/tmp/x\u001b[2Jy\u202e\nforged: line" };
  const lines = statusLines({ repo: "o/r", data: { ...empty(), foreign: [hostile] }, details: new Map(), now: NOW });
  for (const line of lines) assert.equal(/[\u0000-\u001f\u007f\u202e]/.test(line), false, JSON.stringify(line));
  assert.ok(lines.some((line) => line.includes("\\u001b")));
  assert.equal(lines.some((line) => line.startsWith("forged:")), false);
});

const CI_ASKS_YOU = { checks: [{ name: "test", required: true, state: "completed", result: "needs_action", attempt: 1, failureClass: null }], ci: { state: "completed", result: "needs_action" } };
const DANA_ASKED_CHANGES = { reviews: [{ author: PEOPLE.dana, state: "changes_requested", commit: baseSnapshot().headSha, submittedAt: "2026-12-01T09:20:00.000Z" }], decision: "changes_requested" };

test("a row that waits on nobody prints no wait and never names the author as the one asked", async () => {
  const owned = [{ key: "ENG-12", branch: "feat/eng-12", path: "/work/o-r/ENG-12", tip: "t12", lease: { key: "ENG-12", state: "held", created_at: "2026-12-01T08:00:00.000Z" } }];
  for (const patch of [CI_ASKS_YOU, DANA_ASKED_CHANGES]) {
    const services = {
      pullFor: async () => ({ number: 12, state: "open" }),
      snapshotOf: async () => ({ ...baseSnapshot(), ...patch }),
      judge: (snapshot, held) => attention({ snapshot, reviewers: { dana: REVIEWERS.dana }, policy: POLICY, authority: "ask", lease: held, now: VERDICT_NOW }),
    };
    const { data, details } = await buildStatus({ repo: "o/r", owned, foreign: [], services });
    const line = statusLines({ repo: "o/r", data, details, now: Date.parse(VERDICT_NOW) + 6 * 3_600_000 }).find((text) => text.includes("ENG-12"));
    assert.equal(/waiting [0-9.]+ (minutes|hours|days) on/.test(line), false, line);
    assert.equal(line.includes("octo"), false, line);
  }
});
