import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import * as request from "../../plugins/calmer/skills/calmer/scripts/commands/pr-request-reviews.mjs";
import { ASSETS_DIR } from "../../plugins/calmer/skills/calmer/scripts/core/config/context.mjs";
import { planRequests } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/plan.mjs";
import { settingsOf } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/settings.mjs";
import { loadRegistry } from "../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { schemaOf } from "../../plugins/calmer/skills/calmer/scripts/core/registry/rows.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { SETTINGS, botEntry, entryOf, person, requestedRow, snapshotOf, teamEntry } from "./lib/snapshots.mjs";

const capped = (cap) => ({ ...SETTINGS, perPersonCap: cap });
const loaded = (loads, review = {}) => snapshotOf({ review: { loads, ...review } });
const plan = (reviewers, snapshot, cap = 5) => planRequests({ snapshot, reviewers, settings: capped(cap) });
const waiting = (name, count, cap = 5) => `reviewer "${name}" already has ${count} reviews waiting, and the limit is ${cap}`;

test("the row review.per_person_cap is a whole number or off, starts at 5 and needs a change host", () => {
  const row = loadRegistry(join(ASSETS_DIR, "registry")).rows.get("review.per_person_cap");
  assert.deepEqual([row.default, row.yield, row.category, row.requires, row.layers], [5, null, "review", ["change-host"], ["global", "org", "repo"]]);
  const accepts = schemaOf(row.type);
  for (const value of [1, 5, 40, "off"]) assert.deepEqual(accepts(value), [], String(value));
  for (const value of [0, -1, 2.5, "7", "none", false, null]) assert.notDeepEqual(accepts(value), [], String(value));
});

test("the setting is the configured cap, the word off, or 5 when nothing is configured", () => {
  assert.equal(settingsOf({ perPersonCap: 7 }).perPersonCap, 7);
  assert.equal(settingsOf({ perPersonCap: "off" }).perPersonCap, "off");
  assert.equal(settingsOf({}).perPersonCap, 5);
  assert.equal(settingsOf().perPersonCap, 5);
});

test("a reviewer asked every time who already has the cap of reviews waiting is still asked, with a warning", () => {
  const found = plan([entryOf("dana")], loaded({ dana: 5 }));
  assert.deepEqual(found.userLogins, ["dana"]);
  assert.deepEqual(found.notes, [waiting("dana", 5)]);
});

test("one review below the cap, a person with no count and a snapshot with no counts give no warning", () => {
  assert.deepEqual(plan([entryOf("dana")], loaded({ dana: 4 })).notes, []);
  assert.deepEqual(plan([entryOf("dana")], loaded({ kim: 9 })).notes, []);
  assert.deepEqual(plan([entryOf("dana")], snapshotOf()).notes, []);
});

test("a count is matched to the login without regard to case", () => {
  assert.deepEqual(plan([entryOf("Dana", { who: "Dana" })], loaded({ dana: 6 })).notes, [waiting("Dana", 6)]);
});

test("a backup reviewer over the cap is skipped with the reason, and one under it still stands in when nobody is present", () => {
  const over = plan([entryOf("dana", { when: "fallback" })], loaded({ dana: 5 }));
  assert.deepEqual(over.userLogins, []);
  assert.deepEqual(over.skipped, [{ name: "dana", why: `${waiting("dana", 5)}, so the backup reviewer is skipped` }]);
  assert.deepEqual(over.notes, []);
  assert.deepEqual(plan([entryOf("dana", { when: "fallback" })], loaded({ dana: 4 })).userLogins, ["dana"]);
});

test("a reviewer for some files who is over the cap is asked with a warning when a file matches, and is skipped as before when none does", () => {
  const reviewer = entryOf("dana", { when: { paths: ["src/**"] } });
  const matched = plan([reviewer], loaded({ dana: 8 }));
  assert.deepEqual([matched.userLogins, matched.notes], [["dana"], [waiting("dana", 8)]]);
  const none = plan([reviewer], loaded({ dana: 8 }, { paths: ["docs/a.md"] }));
  assert.deepEqual([none.userLogins, none.notes, none.skipped.length], [[], [], 1]);
});

test("with the cap off nobody is warned or skipped, whatever the counts", () => {
  const found = plan([entryOf("dana"), entryOf("kim", { when: "fallback" })], loaded({ dana: 99, kim: 99 }), "off");
  assert.deepEqual([found.userLogins, found.notes, found.skipped], [["dana"], [], [{ name: "kim", why: 'reviewer "kim" is a fallback and somebody is already present' }]]);
  assert.deepEqual(plan([entryOf("dana", { when: "fallback" })], loaded({ dana: 99 }), "off").userLogins, ["dana"]);
});

test("settings that carry no cap leave every earlier result as it was", () => {
  const found = planRequests({ snapshot: loaded({ dana: 99 }), reviewers: [entryOf("dana")], settings: SETTINGS });
  assert.deepEqual([found.userLogins, found.notes], [["dana"], []]);
});

test("teams and bots are never counted, even when the counts name them", () => {
  const found = plan([teamEntry("core"), botEntry("octo-bot")], loaded({ core: 50, "octo-bot[bot]": 50, "id-octo-bot": 50 }));
  assert.deepEqual([found.teamSlugs, found.botLogins, found.notes], [["core"], ["octo-bot[bot]"], []]);
});

test("a warning is given only for a reviewer that is really requested", () => {
  const found = planRequests({ snapshot: loaded({ dana: 6, kim: 6 }), reviewers: [entryOf("dana"), entryOf("kim")], settings: { ...capped(5), requestLimit: 1 } });
  assert.deepEqual([found.userLogins, found.notes], [["dana"], [waiting("dana", 6)]]);
});

function ctxOf(config, snapshot) {
  const provider = createFakeProvider();
  const log = [];
  const after = { ...snapshot, requested: [requestedRow(person("dana"))] };
  provider.changeHost.snapshot = async () => (log.length > 0 ? after : snapshot);
  provider.changeHost.requestReviews = async (_ref, wanted) => {
    log.push(wanted);
    return {};
  };
  const output = [];
  const reviewers = { dana: { kind: "human", who: "dana", id: "id-dana", when: "always", rules: {} } };
  const identity = { host: "github.com", owner: "o", repo: "r" };
  return { ctx: { changeHost: provider.changeHost, identity, runtime: { config: (key) => ({ "review.reviewers": reviewers, ...config })[key] }, sleep: async () => {}, output: { line: async (text) => output.push(text) } }, log };
}

test("the command reads review.per_person_cap: a count over the cap is warned about, and one under it is not", async () => {
  const snapshot = loaded({ dana: 6 });
  const strict = ctxOf({ "review.per_person_cap": 5 }, snapshot);
  const warned = await request.run(["7"], strict.ctx);
  assert.equal(warned.exit, 0);
  assert.ok(warned.lines.includes(waiting("dana", 6)), warned.lines.join("\n"));
  assert.equal(strict.log.length, 1);
  const lax = ctxOf({ "review.per_person_cap": 7 }, snapshot);
  assert.ok(!(await request.run(["7"], lax.ctx)).lines.some((line) => /reviews waiting/.test(line)));
  assert.ok(!(await request.run(["7"], ctxOf({ "review.per_person_cap": "off" }, snapshot).ctx)).lines.some((line) => /reviews waiting/.test(line)));
});
