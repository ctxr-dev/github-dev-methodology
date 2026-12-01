import assert from "node:assert/strict";
import { test } from "node:test";
import { entryProblems, matchPerson, matchTeam, noIdLine, readReviewers } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/people.mjs";
import { bot, entryOf, person, teamEntry } from "./lib/snapshots.mjs";

const RULES = ["round_cap", "severity_map", "mode", "timeout_min"];
const map = (entries) => readReviewers(entries, { allowedRules: RULES });

test("a fixed rule cannot be overridden: the entry is refused and the problem names the rule", () => {
  const found = map({ dana: { kind: "human", who: "dana", id: "u2", when: "always", rules: { merge_style: "squash" } } });
  assert.deepEqual(found.entries, []);
  assert.deepEqual(found.problems, ['the rule "merge_style" of reviewer "dana" cannot be set per reviewer']);
});

test("a per-reviewer rule is kept on the entry", () => {
  const found = map({ dana: { kind: "human", who: "dana", id: "u2", when: "always", rules: { round_cap: 2 } } });
  assert.deepEqual(found.problems, []);
  assert.deepEqual(found.entries.map((item) => item.rules), [{ round_cap: 2 }]);
});

test("only human, team and bot are kinds, and each kind writes its name in its own form", () => {
  assert.match(map({ a: { kind: "command", who: "x", when: "always" } }).problems[0], /not one of human, team, bot/);
  assert.match(map({ a: { kind: "team", who: "dana", when: "always" } }).problems[0], /org\/team/);
  assert.match(map({ a: { kind: "bot", who: "reviewer", when: "always" } }).problems[0], /\[bot\]/);
  assert.match(map({ a: { kind: "human", who: "acme/dana", when: "always" } }).problems[0], /plain login/);
  assert.match(map({ a: { kind: "human", who: "", when: "always" } }).problems[0], /needs a name/);
  assert.deepEqual(map({ a: { kind: "team", who: "acme/leads", when: "fallback" }, b: { kind: "bot", who: "copilot-pull-request-reviewer[bot]", when: "always" } }).problems, []);
});

test("when is always, fallback or one paths list that is not empty", () => {
  for (const when of ["sometimes", { paths: [] }, { paths: [""] }, { paths: ["docs/**"], also: 1 }, undefined, null, 3]) {
    assert.match(map({ a: { kind: "human", who: "dana", when } }).problems[0], /not always, fallback or/, JSON.stringify(when));
  }
  assert.deepEqual(map({ a: { kind: "human", who: "dana", when: { paths: ["docs/**", "*.md"] } } }).problems, []);
});

test("a null entry is a dropped tombstone and is neither read nor reported", () => {
  const found = map({ gone: null, dana: { kind: "human", who: "dana", id: "u2", when: "always" } });
  assert.deepEqual(found.entries.map((item) => item.name), ["dana"]);
  assert.deepEqual(found.problems, []);
});

test("C207: an entry with no id is unavailable and the line names the step that stores the id", () => {
  const found = map({ dana: { kind: "human", who: "dana", when: "always" }, kim: { kind: "human", who: "kim", id: "", when: "always" }, eli: { kind: "human", who: "eli", id: "u9", when: "always" } });
  assert.deepEqual(found.entries.map((item) => [item.name, item.available, item.id]), [["dana", false, null], ["kim", false, null], ["eli", true, "u9"]]);
  assert.match(noIdLine("dana"), /^reviewer "dana" has no id, so it is unavailable: run calmer init/);
  assert.deepEqual(entryProblems("dana", { kind: "human", who: "dana", id: 7, when: "always" }), ['reviewer "dana" has an id that is not text']);
});

test("C179: a renamed account still counts, and a reused login or a user named like a bot never counts", () => {
  const dana = entryOf("dana", { who: "dana", id: "u2" });
  assert.equal(matchPerson(dana, person("dana-renamed", { id: "u2" })), true);
  assert.equal(matchPerson(dana, person("dana", { id: "u77" })), false);
  const copilot = entryOf("copilot", { kind: "bot", who: "copilot[bot]", id: "b1" });
  assert.equal(matchPerson(copilot, bot("copilot", { id: "b1" })), true);
  assert.equal(matchPerson(copilot, person("copilot[bot]", { id: "u5" })), false);
  assert.equal(matchPerson(copilot, person("copilot[bot]", { id: "b1" })), false);
});

test("an entry with no id matches nobody, even a person that carries the same login", () => {
  const nameless = entryOf("dana", { id: null, available: false });
  assert.equal(matchPerson(nameless, person("dana", { id: "u2" })), false);
  assert.equal(matchTeam({ ...teamEntry("acme/leads"), id: null, available: false }, { id: null, slug: "acme/leads" }), false);
});

test("a team is matched on its id and a person entry never matches a team", () => {
  const leads = teamEntry("acme/leads");
  assert.equal(matchTeam(leads, { id: "team-acme/leads", slug: "renamed/leads" }), true);
  assert.equal(matchTeam(leads, { id: "other", slug: "acme/leads" }), false);
  assert.equal(matchTeam(entryOf("dana"), { id: "id-dana" }), false);
  assert.equal(matchPerson(leads, person("acme/leads", { id: "team-acme/leads" })), false);
});
