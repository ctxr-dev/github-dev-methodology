import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { MAX_QUOTES, QO, QO_TOPICS, overlapQuestions, overlapWrites } from "../../plugins/calmer/skills/calmer/scripts/core/harness-scan/question.mjs";
import { PATTERN_TOTAL, TOPICS_PATH, YIELDING_TOTAL, loadTopics, topicProblems, topicsOfLine } from "../../plugins/calmer/skills/calmer/scripts/core/harness-scan/topics.mjs";
import { CATEGORIES } from "../../plugins/calmer/skills/calmer/scripts/core/init/categories.mjs";
import { answerFor } from "../../plugins/calmer/skills/calmer/scripts/core/naming/modes.mjs";
import { SKILL_DIR } from "./lib/world.mjs";

const data = () => JSON.parse(readFileSync(TOPICS_PATH, "utf8"));
const topics = loadTopics();
const roots = { account: "/acct", repoRoot: "/repo" };

const SAMPLES = {
  "branch-names": ["Branch names follow type/key", "Use this branch naming scheme", "Name your branches after the task"],
  "pr-titles": ["Pull request titles must be short", "PR titles use sentence case", "Titles follow the conventional style"],
  "pr-descriptions": ["Pull request descriptions explain why", "Use the PR template", "Describe the PR in two lines"],
  "commit-format": ["Commit messages are imperative", "We use conventional commits"],
  "pr-splitting": ["Keep small pull requests", "Split big changes into smaller PRs"],
  review: ["Code review is required for every PR", "Reviewers must approve first"],
  worktrees: ["Use git worktrees", "One worktree per task"],
  merging: ["Squash and merge only", "Never merge your own PR", "Use the merge queue"],
};
const DECOYS = ["The main branch is protected", "The book titles are long", "Describe the bug", "Commit often", "Small talk is fine", "Review the logs", "A network tree", "Merge conflicts are annoying"];

test("the data file holds twelve line patterns and five yielding topics", () => {
  const value = data();
  assert.equal(value.topics.flatMap((topic) => topic.patterns).length, PATTERN_TOTAL);
  assert.equal(PATTERN_TOTAL, 12);
  assert.equal(YIELDING_TOTAL, 5);
  assert.deepEqual(value.topics.filter((topic) => topic.yields !== null).map((topic) => topic.id).sort(), ["branch-names", "pr-descriptions", "pr-splitting", "pr-titles", "review"]);
  assert.deepEqual(topicProblems(value), []);
});

test("the five yielding topics write the values the spec names", () => {
  const yields = Object.fromEntries(topics.filter((topic) => topic.yields !== null).map((topic) => [topic.id, topic.yields]));
  for (const [id, key, kind] of [["branch-names", "naming.branch", "branch"], ["pr-titles", "naming.title", "title"], ["pr-descriptions", "naming.body", "body"]]) {
    assert.equal(yields[id].key, key);
    assert.deepEqual(yields[id].yourRule, { mode: "own" });
    assert.deepEqual(yields[id].calmer, answerFor(kind, "calmer"));
  }
  assert.deepEqual(yields["pr-splitting"], { key: "splitting.guide", yourRule: "off", calmer: "on" });
  assert.deepEqual(yields.review, { key: "review.enabled", yourRule: false, calmer: true });
  assert.deepEqual(topics.filter((topic) => topic.yields === null).map((topic) => topic.id).sort(), ["commit-format", "merging", "worktrees"]);
});

test("every topic names a real init category", () => {
  const ids = CATEGORIES.map((category) => category.id);
  for (const topic of topics) assert.ok(ids.includes(topic.category), `${topic.id} names ${topic.category}`);
});

test("the yield of a topic equals the yield of its registry row wherever the row exists", () => {
  const folder = join(SKILL_DIR, "assets/registry");
  const rows = readdirSync(folder).filter((name) => name.endsWith(".json")).flatMap((name) => JSON.parse(readFileSync(join(folder, name), "utf8")));
  const found = topics.filter((topic) => topic.yields !== null && rows.some((row) => row.id === topic.yields.key));
  assert.ok(found.length >= 3);
  for (const topic of found) assert.deepEqual(rows.find((row) => row.id === topic.yields.key).yield, topic.yields.yourRule, topic.id);
});

test("each of the twelve patterns matches a sample line and no decoy line", () => {
  for (const topic of topics) {
    for (const matcher of topic.matchers) assert.ok(SAMPLES[topic.id].some((line) => matcher.test(line)), `${topic.id}: ${matcher.source} matches no sample`);
    for (const line of SAMPLES[topic.id]) assert.ok(topicsOfLine(topics, line).some((entry) => entry.id === topic.id), `${topic.id}: ${line}`);
  }
  for (const line of DECOYS) assert.deepEqual(topicsOfLine(topics, line).map((topic) => topic.id), [], line);
});

test("damaged overlap data is refused with a reason", () => {
  const withTopics = (change) => {
    const value = data();
    change(value);
    return topicProblems(value);
  };
  assert.ok(withTopics((value) => value.topics[0].patterns.pop()).some((problem) => problem.includes("12 line patterns")));
  assert.ok(withTopics((value) => { value.topics[0].yields = null; }).some((problem) => problem.includes("5 topics must yield")));
  assert.ok(withTopics((value) => { value.topics[1].id = value.topics[0].id; }).some((problem) => problem.includes("repeated")));
  assert.ok(withTopics((value) => { value.topics[0].patterns[0] = "(unclosed"; }).some((problem) => problem.includes("does not compile")));
  assert.ok(withTopics((value) => { value.topics[0].yields.key = "Not A Key"; }).length > 0);
  assert.ok(withTopics((value) => { value.topics[0].extra = 1; }).length > 0);
  assert.ok(withTopics((value) => { value.v = 2; }).length > 0);
});

const hit = (topic, line, path = "/repo/AGENTS.md") => ({ topic, path, line, quote: `rule ${line}` });

test("the overlap question is asked only for yielding topics of a selected category", () => {
  const result = { hits: [hit("branch-names", 2), hit("commit-format", 3), hit("worktrees", 4), hit("review", 5), hit("merging", 6)] };
  const asked = (selected) => overlapQuestions({ result, topics, selected, roots }).map((question) => question.key);
  assert.deepEqual(asked(["pull-requests"]), ["naming.branch"]);
  assert.deepEqual(asked(["review"]), ["review.enabled"]);
  assert.deepEqual(asked(["pull-requests", "review"]), ["naming.branch", "review.enabled"]);
  assert.deepEqual(asked([]), []);
  assert.deepEqual(asked(["work-copies", "permissions"]), []);
});

test("the question quotes at most three lines with their place and defaults to the user's rule", () => {
  const hits = [1, 2, 3, 4, 5].map((line) => hit("branch-names", line));
  const [question] = overlapQuestions({ result: { hits }, topics, selected: ["pull-requests"], roots });
  assert.equal(question.quotes.length, MAX_QUOTES);
  assert.equal(question.quotes[0], '"rule 1" (AGENTS.md:1)');
  assert.ok(question.text.startsWith("Your rule already covers this: "));
  assert.ok(question.text.endsWith(QO_TOPICS["branch-names"].phrase + "?"));
  assert.deepEqual(question.options.map((option) => option.id), ["yours", "calmer"]);
  assert.deepEqual(question.options.map((option) => option.default === true), [true, false]);
  assert.equal(question.options[0].text, QO.yours);
  assert.equal(question.category, "pull-requests");
});

test("a path outside the repository and the account is quoted as it is", () => {
  const [question] = overlapQuestions({ result: { hits: [hit("branch-names", 9, "/other/place/AGENTS.md"), hit("branch-names", 3, "/acct/.agents/rules/a.md")] }, topics, selected: ["pull-requests"], roots });
  assert.deepEqual(question.quotes, ['"rule 9" (/other/place/AGENTS.md:9)', '"rule 3" (~/.agents/rules/a.md:3)']);
});

test("the answer writes the row's yield for your rule and the row's own value for Calmer, at the layer only", () => {
  assert.deepEqual(overlapWrites(topics, { "branch-names": "yours", "pr-splitting": "yours", review: "yours" }), { "naming.branch": { mode: "own" }, "splitting.guide": "off", "review.enabled": false });
  assert.deepEqual(overlapWrites(topics, { "pr-titles": "calmer", "pr-descriptions": "calmer", "pr-splitting": "calmer", review: "calmer" }), { "naming.title": answerFor("title", "calmer"), "naming.body": answerFor("body", "calmer"), "splitting.guide": "on", "review.enabled": true });
  const written = overlapWrites(topics, { "branch-names": "yours" });
  written["naming.branch"].mode = "changed";
  assert.deepEqual(overlapWrites(topics, { "branch-names": "yours" }), { "naming.branch": { mode: "own" } });
});

test("an answer for a topic that never asks, or an option that does not exist, is refused", () => {
  for (const id of ["commit-format", "worktrees", "merging", "nope"]) assert.throws(() => overlapWrites(topics, { [id]: "yours" }), RangeError);
  for (const option of ["maybe", "Your rule decides (Calmer stays quiet)", "", undefined, null, 1]) assert.throws(() => overlapWrites(topics, { "branch-names": option }), RangeError);
});

test("only the three read-only topics lack question text", () => {
  assert.deepEqual(Object.keys(QO_TOPICS).sort(), ["branch-names", "pr-descriptions", "pr-splitting", "pr-titles", "review"]);
});
