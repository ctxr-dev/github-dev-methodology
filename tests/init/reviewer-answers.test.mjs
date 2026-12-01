import assert from "node:assert/strict";
import { test } from "node:test";
import { layered } from "../../plugins/calmer/skills/calmer/scripts/core/registry/resolve.mjs";
import { readReviewers } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/people.mjs";
import { REPO, realRegistry, world } from "./lib/flow.mjs";
import { ghReads } from "./lib/gh-reads.mjs";
import { REVIEWS_ON } from "./lib/reviews.mjs";

const COPILOT = "copilot-pull-request-reviewer[bot]";
const KNOWN = { "users/dana-lead": "ID-dana", "users/sam": "ID-sam", "users/coderabbitai[bot]": "ID-rabbit", [`users/${COPILOT}`]: "ID-copilot", "orgs/acme/teams/security": "ID-security" };
const ROW = realRegistry().rows.get("review.reviewers");
const effective = (w) => layered([w.layer("org"), w.layer("repo")].filter(Boolean), ROW).value;
const questionsOf = async (w, args = []) => (await w.run([...args, "--categories", "review", "--questions"])).data.questions;

async function prWorld(t, known = KNOWN) {
  const reads = ghReads(known);
  const w = world(t, { identity: REPO, extra: { exec: reads.exec } });
  await w.run(["--layer", "global", "--answers", w.answer(["Q1.1", "pr-only"])]);
  assert.equal((await w.run(REVIEWS_ON)).exit, 0);
  return { w, reads };
}

test("Only Copilot writes one bot entry with the node id that one read returned", async (t) => {
  const { w, reads } = await prWorld(t);
  const result = await w.run(["--answers", w.answer(["Q4.2", "copilot"])]);
  assert.equal(result.exit, 0);
  assert.deepEqual(w.layer("repo").set["review.reviewers"], { [COPILOT]: { kind: "bot", who: COPILOT, id: "ID-copilot", when: "always" } });
  assert.deepEqual(reads.calls, [["gh", "api", "users/copilot-pull-request-reviewer%5Bbot%5D", "--jq", ".node_id"]]);
});

test("These people takes several names with one rule and stores an id for each", async (t) => {
  const { w } = await prWorld(t);
  const answers = w.answer(["Q4.2", "people"], ["Q4.4", undefined, "dana-lead, sam"], ["Q4.5", "files"], ["Q4.6", undefined, "src/login/*\ndocs"]);
  assert.equal((await w.run(["--answers", answers])).exit, 0);
  const when = { paths: ["src/login/*", "docs"] };
  assert.deepEqual(w.layer("repo").set["review.reviewers"], {
    "dana-lead": { kind: "human", who: "dana-lead", id: "ID-dana", when },
    sam: { kind: "human", who: "sam", id: "ID-sam", when },
  });
});

test("Someone else with Add another builds a team and then a bot, in the order answered", async (t) => {
  const { w, reads } = await prWorld(t);
  const answers = w.answer(["Q4.2", "other"], ["Q4.3", "team"], ["Q4.4", undefined, "acme/security"], ["Q4.5", "if-nobody"], ["Q4.6.1", "yes"], ["Q4.3", "bot"], ["Q4.4", undefined, "coderabbitai[bot]"], ["Q4.5", "always"], ["Q4.6.1", "no"]);
  assert.equal((await w.run(["--answers", answers])).exit, 0);
  assert.deepEqual(w.layer("repo").set["review.reviewers"], {
    "acme/security": { kind: "team", who: "acme/security", id: "ID-security", when: "fallback" },
    "coderabbitai[bot]": { kind: "bot", who: "coderabbitai[bot]", id: "ID-rabbit", when: "always" },
  });
  assert.deepEqual(reads.calls.map((call) => call[2]), ["orgs/acme/teams/security", "users/coderabbitai%5Bbot%5D"]);
});

test("These people can be followed by another reviewer of a different kind, and the last Add another may be left out", async (t) => {
  const { w } = await prWorld(t);
  const answers = w.answer(["Q4.2", "people"], ["Q4.4", undefined, "dana-lead"], ["Q4.6.1", "yes"], ["Q4.3", "team"], ["Q4.4", undefined, "acme/security"]);
  assert.equal((await w.run(["--answers", answers])).exit, 0);
  assert.deepEqual(Object.keys(w.layer("repo").set["review.reviewers"]), ["dana-lead", "acme/security"]);
});

test("a repository answer replaces the list of its organization: inherited names it does not keep are set to null", async (t) => {
  const { w } = await prWorld(t);
  assert.equal((await w.run(["--layer", "org", "--answers", w.answer(["Q4.2", "people"], ["Q4.4", undefined, "dana-lead, sam"])])).exit, 0);
  await w.run(["--answers", w.answer(["Q4.2", "people"], ["Q4.4", undefined, "sam"], ["Q4.5", "files"], ["Q4.6", undefined, "docs"])]);
  assert.equal(w.layer("repo").set["review.reviewers"]["dana-lead"], null);
  assert.deepEqual(Object.keys(effective(w)), ["sam"]);
  assert.deepEqual(effective(w).sam.when, { paths: ["docs"] });
  await w.run(["--answers", w.answer(["Q4.2", "nobody"])]);
  assert.deepEqual(w.layer("repo").set["review.reviewers"], { "dana-lead": null, sam: null });
  assert.deepEqual(effective(w), {});
  await w.run(["--answers", w.answer(["Q4.2", "inherit"])]);
  assert.equal(Object.hasOwn(w.layer("repo").set, "review.reviewers"), false);
  assert.deepEqual(Object.keys(effective(w)).sort(), ["dana-lead", "sam"]);
});

test("Nobody extra at the organization is an empty list, and the empty list is an override that stays", async (t) => {
  const { w } = await prWorld(t);
  assert.equal((await w.run(["--layer", "org", "--answers", w.answer(["Q4.2", "nobody"])])).exit, 0);
  assert.deepEqual(w.layer("org").set["review.reviewers"], {});
});

test("what init writes is what the reviewer planner reads: every entry is valid and available", async (t) => {
  const { w } = await prWorld(t);
  const answers = w.answer(["Q4.2", "other"], ["Q4.3", "human"], ["Q4.4", undefined, "dana-lead"], ["Q4.6.1", "yes"], ["Q4.3", "team"], ["Q4.4", undefined, "acme/security"], ["Q4.5", "files"], ["Q4.6", undefined, "docs"], ["Q4.6.1", "yes"], ["Q4.3", "bot"], ["Q4.4", undefined, COPILOT]);
  assert.equal((await w.run(["--answers", answers])).exit, 0);
  const { entries, problems } = readReviewers(effective(w));
  assert.deepEqual(problems, []);
  assert.deepEqual(entries.map((entry) => [entry.name, entry.kind, entry.available]), [["dana-lead", "human", true], ["acme/security", "team", true], [COPILOT, "bot", true]]);
});

test("a name that GitHub does not know is stored without an id and the answer names the step that fixes it", async (t) => {
  const { w } = await prWorld(t, {});
  const result = await w.run(["--answers", w.answer(["Q4.2", "people"], ["Q4.4", undefined, "dana-lead"])]);
  assert.equal(result.exit, 0);
  assert.deepEqual(w.layer("repo").set["review.reviewers"], { "dana-lead": { kind: "human", who: "dana-lead", when: "always" } });
  assert.match(result.lines.join("\n"), /reviewer "dana-lead" has no id, so it is unavailable: run calmer init and add the reviewer again/);
  assert.equal(readReviewers(effective(w)).entries[0].available, false);
});

test("a read that returns no node id (empty or null) is stored without an id", async (t) => {
  const { w } = await prWorld(t, { "users/dana-lead": "null", "users/sam": "" });
  const result = await w.run(["--answers", w.answer(["Q4.2", "people"], ["Q4.4", undefined, "dana-lead, sam"])]);
  assert.equal(result.exit, 0);
  assert.deepEqual(Object.values(w.layer("repo").set["review.reviewers"]).map((entry) => Object.hasOwn(entry, "id")), [false, false]);
  assert.equal(result.lines.filter((line) => /has no id, so it is unavailable/.test(line)).length, 2);
});

test("on a second host the read names that host, and a person is read from users while a team is read from its organization", async (t) => {
  const reads = ghReads({ "users/dana-lead": "ID-dana", "orgs/acme/teams/security": "ID-security" });
  const w = world(t, { identity: { ...REPO, host: "git.example.com" }, extra: { exec: reads.exec } });
  await w.run(["--layer", "global", "--answers", w.answer(["Q1.1", "pr-only"], ["Q1.5", "add"], ["Q1.5.1", undefined, "git.example.com"])]);
  await w.run(REVIEWS_ON);
  const answers = w.answer(["Q4.2", "people"], ["Q4.4", undefined, "dana-lead"], ["Q4.6.1", "yes"], ["Q4.3", "team"], ["Q4.4", undefined, "acme/security"]);
  assert.equal((await w.run(["--answers", answers])).exit, 0);
  assert.deepEqual(reads.calls.map((call) => call.slice(1, 4)), [["api", "--hostname", "git.example.com"], ["api", "--hostname", "git.example.com"]]);
  assert.deepEqual(reads.calls.map((call) => call[4]), ["users/dana-lead", "orgs/acme/teams/security"]);
  assert.equal(w.layer("repo").set["review.reviewers"]["acme/security"].id, "ID-security");
});

test("with no recorded gh nothing is run: the entries are stored without an id", async (t) => {
  const w = world(t, { identity: REPO });
  await w.run(["--layer", "global", "--answers", w.answer(["Q1.1", "pr-only"])]);
  await w.run(REVIEWS_ON);
  const result = await w.run(["--answers", w.answer(["Q4.2", "copilot"])]);
  assert.equal(result.exit, 0);
  assert.equal(Object.hasOwn(w.layer("repo").set["review.reviewers"][COPILOT], "id"), false);
  assert.match(result.lines.join("\n"), /has no id, so it is unavailable/);
});

const REFUSED = [
  ["a reviewer answer before Q4.2", [["Q4.4", undefined, "dana-lead"]], /Q4\.2 comes first/],
  ["Q4.2 asked twice", [["Q4.2", "copilot"], ["Q4.6.1", "yes"], ["Q4.2", "people"]], /Q4\.2 is asked once/],
  ["a name after Only Copilot", [["Q4.2", "copilot"], ["Q4.4", undefined, "dana-lead"]], /Q4\.4 is not asked after Q4\.2 is "copilot"/],
  ["a kind after These people", [["Q4.2", "people"], ["Q4.3", "team"], ["Q4.4", undefined, "acme/security"]], /Q4\.3 is not asked after Q4\.2 is "people"/],
  ["no name after These people", [["Q4.2", "people"]], /Q4\.4 is needed/],
  ["no kind after Someone else", [["Q4.2", "other"], ["Q4.4", undefined, "dana-lead"]], /Q4\.3 is needed/],
  ["a name answer that holds no name", [["Q4.2", "people"], ["Q4.4", undefined, " , ,\n"]], /Q4\.4 is needed/],
  ["files without a list", [["Q4.2", "people"], ["Q4.4", undefined, "dana-lead"], ["Q4.5", "files"]], /Q4\.5.*needs the answer Q4\.6/],
  ["a list without files", [["Q4.2", "people"], ["Q4.4", undefined, "dana-lead"], ["Q4.5", "always"], ["Q4.6", undefined, "docs"]], /Q4\.6 is only asked after Q4\.5 is "files"/],
  ["another reviewer that never follows", [["Q4.2", "people"], ["Q4.4", undefined, "dana-lead"], ["Q4.6.1", "yes"]], /Q4\.6\.1 is "yes" but no answers/],
  ["answers after the last reviewer", [["Q4.2", "people"], ["Q4.4", undefined, "dana-lead"], ["Q4.6.1", "no"], ["Q4.3", "team"], ["Q4.4", undefined, "acme/security"]], /Q4\.6\.1 .*another reviewer follow/],
  ["two reviewers with no Add another between them", [["Q4.2", "people"], ["Q4.4", undefined, "dana-lead"], ["Q4.4", undefined, "sam"]], /Q4\.4 is answered twice for one reviewer/],
  ["the same reviewer twice", [["Q4.2", "people"], ["Q4.4", undefined, "sam, sam"]], /reviewer "sam" is listed twice/],
  ["a team that is not org/team", [["Q4.2", "other"], ["Q4.3", "team"], ["Q4.4", undefined, "security"]], /must be written org\/team/],
  ["a bot without [bot]", [["Q4.2", "other"], ["Q4.3", "bot"], ["Q4.4", undefined, "coderabbitai"]], /must be written with \[bot\]/],
  ["a person written as a team", [["Q4.2", "people"], ["Q4.4", undefined, "acme/dana"]], /must be a plain login/],
  ["Keep what the place above uses with a name", [["Q4.2", "inherit"], ["Q4.4", undefined, "dana-lead"]], /Q4\.4 is not asked after Q4\.2 is "inherit"/],
  ["Nobody extra with a rule", [["Q4.2", "nobody"], ["Q4.5", "always"]], /Q4\.5 is not asked after Q4\.2 is "nobody"/],
  ["a text where an option is needed", [["Q4.2", "people"], ["Q4.4", undefined, "dana-lead"], ["Q4.5", "sometimes"]], /Q4\.5: "sometimes" is not an option id/],
];

for (const [name, pairs, message] of REFUSED) {
  test(`refused with nothing written and no read made: ${name}`, async (t) => {
    const { w, reads } = await prWorld(t);
    const result = await w.run(["--answers", w.answer(...pairs)]);
    assert.equal(result.exit, 2);
    assert.match(result.lines.join("\n"), message);
    assert.equal(w.layer("repo"), undefined);
    assert.deepEqual(reads.calls, []);
  });
}

test("the review questions list Q4.1, Q4.7 and Q4.10 everywhere, and the reviewer questions at the organization and the repository, never at your defaults", async (t) => {
  const { w } = await prWorld(t);
  const reviewerIds = ["Q4.2", "Q4.3", "Q4.4", "Q4.5", "Q4.6", "Q4.6.1"];
  assert.deepEqual((await questionsOf(w)).map((item) => item.id), ["Q4.1", ...reviewerIds, "Q4.7", "Q4.8", "Q4.9", "Q4.10"]);
  assert.deepEqual((await questionsOf(w, ["--layer", "org"])).map((item) => item.id), ["Q4.1", ...reviewerIds, "Q4.7", "Q4.8", "Q4.9", "Q4.10"]);
  assert.deepEqual((await questionsOf(w, ["--layer", "global"])).map((item) => item.id), ["Q4.1", "Q4.7", "Q4.8", "Q4.9", "Q4.10"]);
  assert.equal((await w.run(["--layer", "global", "--answers", w.answer(["Q4.2", "nobody"])])).exit, 2);
});

test("on branches-only none of the reviewer questions is asked", async (t) => {
  const w = world(t, { identity: REPO });
  assert.equal((await w.run(["--categories", "review", "--questions"])).exit, 2);
  assert.equal((await w.run(["--answers", w.answer(["Q4.2", "nobody"])])).exit, 2);
  assert.equal((await w.run(["--answers", w.answer(["Q4.8", "none"])])).exit, 2);
});

test("the first option of Q4.2 names the choice that the effective list makes", async (t) => {
  const { w } = await prWorld(t);
  const first = async () => (await questionsOf(w)).find((item) => item.id === "Q4.2").options[0].text;
  assert.equal(await first(), "Use Calmer's default: Nobody extra");
  await w.run(["--layer", "org", "--answers", w.answer(["Q4.2", "other"], ["Q4.3", "bot"], ["Q4.4", undefined, "coderabbitai[bot]"])]);
  assert.equal(await first(), "Keep what acme uses: Someone else");
  await w.run(["--layer", "org", "--answers", w.answer(["Q4.2", "copilot"])]);
  assert.equal(await first(), "Keep what acme uses: Only Copilot");
  await w.run(["--layer", "org", "--answers", w.answer(["Q4.2", "people"], ["Q4.4", undefined, "sam"])]);
  assert.equal(await first(), "Keep what acme uses: These people");
});

test("Q4.8 writes review.draft_first at any layer and inherits again by deleting the key", async (t) => {
  const { w } = await prWorld(t);
  assert.equal((await w.run(["--answers", w.answer(["Q4.8", "none"])])).exit, 0);
  assert.equal(w.layer("repo").set["review.draft_first"], "none");
  assert.equal((await w.run(["--layer", "global", "--answers", w.answer(["Q4.8", "warn"])])).exit, 0);
  assert.equal(w.layer("global").set["review.draft_first"], "warn");
  await w.run(["--answers", w.answer(["Q4.8", "inherit"])]);
  assert.equal(Object.hasOwn(w.layer("repo").set, "review.draft_first"), false);
  assert.equal((await questionsOf(w)).find((item) => item.id === "Q4.8").options[0].text, "Keep what your defaults use: Warn if asked earlier");
});
