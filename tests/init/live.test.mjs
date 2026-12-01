import assert from "node:assert/strict";
import { test } from "node:test";
import { LOCK_KEYS } from "../../plugins/calmer/skills/calmer/scripts/core/init/cards.mjs";
import { CATEGORIES } from "../../plugins/calmer/skills/calmer/scripts/core/init/categories.mjs";
import { listedCategories, liveQuestions } from "../../plugins/calmer/skills/calmer/scripts/core/init/menu.mjs";
import { pages } from "../../plugins/calmer/skills/calmer/scripts/core/init/pages.mjs";
import { conditionHolds, emitQuestion, isLive } from "../../plugins/calmer/skills/calmer/scripts/core/init/questions.mjs";
import { BUILT_IN_PROFILES } from "../../plugins/calmer/skills/calmer/scripts/core/registry/profiles.mjs";
import { REPO, copy, fullRegistry, profiles, realRegistry } from "./lib/flow.mjs";

const stateOf = ({ registry = fullRegistry(), profileId = "branches-only", scope = "repo", facts = {} } = {}) => {
  const profile = profiles().get(profileId);
  return { registry, copy: copy(), layers: [], scope, identity: scope === "global" ? null : REPO, profile, capabilities: [...profile.uses], facts, home: "/nowhere" };
};
const ids = (state) => listedCategories(state).map((category) => category.id);
const question = (id) => copy().questions.get(id);
const live = (id, options) => isLive(question(id), stateOf(options));
const holds = (id, answered, options) => conditionHolds(question(id), stateOf(options), new Map(answered));

test("the real registry lists the three base categories and only categories the full menu lists, in its order", () => {
  for (const profileId of BUILT_IN_PROFILES) {
    const real = ids(stateOf({ registry: realRegistry(), profileId }));
    const full = ids(stateOf({ profileId }));
    for (const id of ["work-split", "pull-requests", "work-copies"]) assert.ok(real.includes(id), `${profileId} ${id}`);
    assert.deepEqual(real, full.filter((id) => real.includes(id)), profileId);
  }
});

test("the real registry lists all seven categories on a layout with a change host and work items", () => {
  assert.deepEqual(ids(stateOf({ registry: realRegistry(), profileId: "flow" })), CATEGORIES.map((category) => category.id));
});

test("on the real registry page 1 offers Permissions and safety on every profile", () => {
  for (const profileId of BUILT_IN_PROFILES) {
    const listed = listedCategories(stateOf({ registry: realRegistry(), profileId }));
    assert.deepEqual(pages(listed, { limit: 4 })[0].map((option) => option.id), ["keep", "permissions", "pull-requests", "more"], profileId);
  }
});

test("with a row behind every question the menu lists 5 categories on branches-only, 6 on pr-only and 7 on the GitHub layouts", () => {
  assert.deepEqual(ids(stateOf({ profileId: "branches-only" })), ["work-split", "pull-requests", "permissions", "transparency", "work-copies"]);
  assert.equal(ids(stateOf({ profileId: "pr-only" })).length, 6);
  assert.equal(ids(stateOf({ profileId: "flow" })).length, 7);
  for (const profileId of BUILT_IN_PROFILES) {
    const uses = profiles().get(profileId).uses;
    assert.equal(ids(stateOf({ profileId })).length, 5 + (uses.includes("change-host") ? 1 : 0) + (uses.includes("work-items") ? 1 : 0), profileId);
  }
});

test("page 1 is the same on every profile and every option limit", () => {
  const first = { 3: ["keep", "permissions", "more"], 4: ["keep", "permissions", "pull-requests", "more"] };
  for (const profileId of BUILT_IN_PROFILES) {
    const listed = listedCategories(stateOf({ profileId }));
    for (const [limit, want] of Object.entries(first)) assert.deepEqual(pages(listed, { limit: Number(limit) })[0].map((option) => option.id), want, `${profileId} ${limit}`);
    assert.equal(pages(listed, { limit: Infinity }).length, 1);
    assert.equal(pages(listed, { limit: 6 })[0][0].id, "keep");
  }
});

test("Q5.7 and Q5.8 are inert on branches-only and asked where there is a change host", () => {
  for (const id of ["Q5.7", "Q5.8"]) {
    assert.equal(live(id, { profileId: "branches-only" }), false, id);
    assert.equal(live(id, { profileId: "pr-only" }), true, id);
  }
});

test("work questions follow their profile, layer and facts", () => {
  assert.equal(live("Q1.4", { profileId: "branches-only" }), true);
  assert.equal(live("Q1.4", { profileId: "pr-only" }), false);
  assert.equal(holds("Q1.4.1", [], { profileId: "pr-only" }), true);
  assert.equal(holds("Q1.4.1", [], { profileId: "branches-only" }), false);
  assert.equal(holds("Q1.4.1", [["Q1.4", "other"]], { profileId: "branches-only" }), true);
  assert.equal(live("Q1.5", { scope: "global" }), true);
  assert.equal(live("Q1.5", { scope: "repo" }), false);
  assert.equal(live("Q1.2", { profileId: "flow" }), false);
  assert.equal(live("Q1.2", { profileId: "flow", facts: { "epic-type-missing": true } }), true);
  assert.equal(live("Q1.2", { profileId: "flow", scope: "global", facts: { "epic-type-missing": true } }), false);
});

test("pull request questions: merge style needs more than one method and a repository layer, the size follow-up needs a limit", () => {
  assert.equal(live("Q3.2", { profileId: "pr-only" }), false);
  assert.equal(live("Q3.2", { profileId: "pr-only", facts: { "merge-methods": true } }), true);
  assert.equal(live("Q3.2", { profileId: "pr-only", scope: "global", facts: { "merge-methods": true } }), false);
  assert.equal(holds("Q3.7", [["Q3.1", "off"]]), false);
  assert.equal(holds("Q3.7", [["Q3.1", "block"]]), true);
  assert.equal(holds("Q3.7", []), true);
  assert.equal(holds("Q3.4.1", []), false);
  assert.equal(holds("Q3.4.1", [["Q3.4", "custom"]]), true);
});

test("Q6.2 is asked on its own on every profile", () => {
  for (const profileId of BUILT_IN_PROFILES) {
    const own = liveQuestions(stateOf({ profileId })).filter((item) => item.category === "transparency").map((item) => item.id);
    assert.ok(own.includes("Q6.2"), profileId);
  }
  const onlyQ62 = liveQuestions(stateOf({ profileId: "branches-only" })).filter((item) => item.category === "transparency").map((item) => item.id);
  assert.deepEqual(onlyQ62, ["Q6.2"]);
  const state = stateOf({ profileId: "branches-only" });
  assert.equal(emitQuestion(question("Q6.2"), state).options[0].text, "Use Calmer's default: The tool's own line");
});

test("review questions need reviews on; permission questions need Your own mix; Q5.8 needs a pull request step that is not never; Q5.6 needs the Codex folder", () => {
  for (const id of ["Q4.2", "Q4.3", "Q4.5", "Q4.8", "Q4.9"]) {
    assert.equal(holds(id, [], { profileId: "pr-only" }), false, id);
    assert.equal(holds(id, [["Q4.1", "reviewers"]], { profileId: "pr-only" }), true, id);
  }
  for (const id of ["Q5.1", "Q5.2", "Q5.3", "Q5.4", "Q5.7"]) {
    assert.equal(holds(id, [["Q5.0", "balanced"]], { profileId: "pr-only" }), false, id);
    assert.equal(holds(id, [["Q5.0", "own-mix"]], { profileId: "pr-only" }), true, id);
  }
  assert.equal(holds("Q5.8", [["Q5.7", "never"]], { profileId: "pr-only" }), false);
  assert.equal(holds("Q5.8", [["Q5.7", "ask"]], { profileId: "pr-only" }), true);
  assert.equal(live("Q5.6"), false);
  assert.equal(live("Q5.6", { facts: { "codex-folder": true } }), true);
  assert.deepEqual(LOCK_KEYS.length, 5);
});
