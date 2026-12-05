import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { answerFor, optionOf } from "../../plugins/calmer/skills/calmer/scripts/core/naming/modes.mjs";
import { layered } from "../../plugins/calmer/skills/calmer/scripts/core/registry/resolve.mjs";
import { rowsOf } from "../../plugins/calmer/skills/calmer/scripts/core/registry/rows.mjs";
import { REPO, fullRegistry, realRegistry, withRows, withoutRows, world } from "./lib/flow.mjs";
import { put, tmpDir } from "./lib/world.mjs";

const BRANCH_RULE = "Branch names use type/KEY-slug.\n";
const SPLITTING = { id: "splitting.guide", category: "pull-requests", type: { enum: ["off", "on"] }, default: "on", yield: "off" };
const REVIEW = { id: "review.enabled", category: "review", type: "boolean", default: false, requires: ["change-host"], yield: false };
const overlapIds = (result) => result.data.questions.filter((item) => item.id.startsWith("overlap.")).map((item) => item.id);
const rule = (w, text, file = ".agents/rules/rules.md") => put(join(w.account, file), text);

test("a branch-name rule of the user's adds one who-decides question before the pull request questions", async (t) => {
  const w = world(t, { identity: REPO });
  rule(w, BRANCH_RULE, ".agents/rules/branches.md");
  const { data, lines } = await w.run(["--categories", "pull-requests", "--questions"]);
  const [overlap] = data.questions;
  assert.equal(overlap.id, "overlap.branch-names");
  assert.equal(overlap.category, "pull-requests");
  assert.equal(overlap.key, "naming.branch");
  assert.deepEqual(overlap.options.map((option) => [option.id, option.default === true]), [["yours", true], ["calmer", false]]);
  assert.deepEqual(overlap.quotes, ['"Branch names use type/KEY-slug." (~/.agents/rules/branches.md:1)']);
  assert.match(overlap.text, /^Your rule already covers this: .*Who decides how branches are named\?$/);
  assert.ok(data.questions.some((item) => item.id === "Q3.4"));
  assert.match(lines.join("\n"), /overlap\.branch-names Your rule already covers this/);
});

test("the question is asked only inside the category that was selected", async (t) => {
  const w = world(t, { identity: REPO });
  rule(w, BRANCH_RULE);
  for (const category of ["work-split", "work-copies"]) assert.deepEqual(overlapIds(await w.run(["--categories", category, "--questions"])), [], category);
  assert.deepEqual(overlapIds(await w.run(["--categories", "work-split,pull-requests", "--questions"])), ["overlap.branch-names"]);
  const listed = (await w.run(["--menu"])).data.categories.map((category) => category.id);
  for (const id of ["work-split", "pull-requests", "work-copies"]) assert.ok(listed.includes(id), id);
});

test("a machine with no rule file asks nothing, and commit format, worktrees and merging are never asked", async (t) => {
  const w = world(t, { identity: REPO });
  assert.deepEqual(overlapIds(await w.run(["--categories", "pull-requests,work-copies", "--questions"])), []);
  rule(w, "Write conventional commits.\nUse one git worktree per task.\nSquash merge every pull request.\n", ".claude/CLAUDE.md");
  assert.deepEqual(overlapIds(await w.run(["--categories", "pull-requests,work-copies", "--questions"])), []);
  const refused = await w.run(["--answers", w.answer(["overlap.worktrees", "yours"])]);
  assert.equal(refused.exit, 2);
  assert.match(refused.lines.join("\n"), /overlap\.worktrees/);
  assert.equal(w.layer("repo"), undefined);
});

test("the files of the repository are read when the folder is a repository", async (t) => {
  const repoRoot = tmpDir(t);
  const w = world(t, { identity: REPO, extra: { repoRoot } });
  put(join(repoRoot, "AGENTS.md"), "Start every PR title with the ticket key.\n");
  const { data } = await w.run(["--categories", "pull-requests", "--questions"]);
  const titles = data.questions.find((item) => item.id === "overlap.pr-titles");
  assert.deepEqual(titles.quotes, ['"Start every PR title with the ticket key." (AGENTS.md:1)']);
  assert.equal(titles.key, "naming.title");
  const outside = world(t, { identity: REPO, extra: { repoRoot: null } });
  assert.deepEqual(overlapIds(await outside.run(["--categories", "pull-requests", "--questions"])), []);
});

test("each yielding topic is asked at most once with at most three quotes", async (t) => {
  const w = world(t, { identity: REPO });
  rule(w, ["Branch names use type/KEY.", "Branch naming is strict.", "Name your branches well.", "Branch prefixes matter.", "Pull request descriptions explain why."].join("\n"));
  const { data } = await w.run(["--categories", "pull-requests", "--questions"]);
  assert.deepEqual(overlapIds({ data }), ["overlap.branch-names", "overlap.pr-descriptions"]);
  assert.equal(data.questions[0].quotes.length, 3);
});

test("your rule writes the row's yield and Calmer writes the row's own value at the layer being edited", async (t) => {
  const w = world(t, { identity: REPO });
  rule(w, BRANCH_RULE);
  assert.equal((await w.run(["--answers", w.answer(["overlap.branch-names", "yours"])])).exit, 0);
  assert.deepEqual(w.layer("repo").set["naming.branch"], { mode: "own" });
  assert.equal((await w.run(["--answers", w.answer(["overlap.branch-names", "calmer"])])).exit, 0);
  assert.deepEqual(w.layer("repo").set["naming.branch"], answerFor("branch", "calmer"));
  assert.equal((await w.run(["--layer", "global", "--answers", w.answer(["overlap.branch-names", "yours"])])).exit, 0);
  assert.deepEqual(w.layer("global").set["naming.branch"], { mode: "own" });
  assert.deepEqual(w.layer("repo").set["naming.branch"], answerFor("branch", "calmer"));
});

test("the answer Calmer's pattern at the repository beats a custom pattern of the organization", async (t) => {
  const w = world(t, { identity: REPO });
  rule(w, BRANCH_RULE);
  await w.run(["--layer", "org", "--answers", w.answer(["Q3.4", "custom"], ["Q3.4.1", undefined, "feat/<title>"])]);
  assert.equal((await w.run(["--answers", w.answer(["overlap.branch-names", "calmer"])])).exit, 0);
  const row = rowsOf(realRegistry()).get("naming.branch");
  assert.equal(optionOf("branch", layered([w.layer("org"), w.layer("repo")], row).value), "calmer");
});

test("an answer for a question that was not asked, an unknown option or display text is refused and nothing is written", async (t) => {
  const w = world(t, { identity: REPO });
  const missing = await w.run(["--answers", w.answer(["overlap.branch-names", "yours"])]);
  assert.equal(missing.exit, 2);
  assert.match(missing.lines.join("\n"), /overlap\.branch-names is not asked here/);
  rule(w, BRANCH_RULE);
  for (const wrong of ["Your rule decides (Calmer stays quiet)", "mine", "", "inherit"]) {
    const refused = await w.run(["--answers", w.answer(["overlap.branch-names", wrong])]);
    assert.equal(refused.exit, 2, wrong);
    assert.match(refused.lines.join("\n"), /not an option id/);
  }
  const typed = await w.run(["--answers", JSON.stringify({ answers: [{ question: "overlap.branch-names", text: "yours" }] })]);
  assert.equal(typed.exit, 2);
  const twice = await w.run(["--answers", w.answer(["overlap.branch-names", "yours"], ["overlap.branch-names", "calmer"])]);
  assert.equal(twice.exit, 2);
  assert.match(twice.lines.join("\n"), /answered twice/);
  assert.equal((await w.run(["--answers", w.answer(["overlap.nonsense", "yours"])])).exit, 2);
  assert.equal(w.layer("repo"), undefined);
});

test("when Calmer decides the regular answer for the same key wins, and when your rule decides a regular answer is refused", async (t) => {
  const w = world(t, { identity: REPO });
  rule(w, BRANCH_RULE);
  const custom = await w.run(["--answers", w.answer(["overlap.branch-names", "calmer"], ["Q3.4", "custom"], ["Q3.4.1", undefined, "feat/<title>"])]);
  assert.equal(custom.exit, 0);
  assert.deepEqual(w.layer("repo").set["naming.branch"], { mode: "template", template: "feat/<title>" });
  const clash = await w.run(["--answers", w.answer(["overlap.branch-names", "yours"], ["Q3.4", "calmer"])]);
  assert.equal(clash.exit, 2);
  assert.match(clash.lines.join("\n"), /overlap\.branch-names and Q3\.4 both set naming\.branch/);
  assert.deepEqual(w.layer("repo").set["naming.branch"], { mode: "template", template: "feat/<title>" });
  const other = await w.run(["--answers", w.answer(["overlap.branch-names", "yours"], ["Q3.5", "calmer"])]);
  assert.equal(other.exit, 0);
  assert.deepEqual(w.layer("repo").set["naming.branch"], { mode: "own" });
  assert.deepEqual(w.layer("repo").set["naming.title"], answerFor("title", "calmer"));
});

test("a topic whose registry row does not exist yet is not asked; with the row it is, and yours writes its yield", async (t) => {
  const splitting = "Prefer small pull requests.\n";
  const without = world(t, { identity: REPO, registry: withoutRows(realRegistry(), "splitting.guide") });
  rule(without, splitting);
  assert.deepEqual(overlapIds(await without.run(["--categories", "pull-requests", "--questions"])), []);
  const registry = withRows(withoutRows(realRegistry(), "splitting.guide"), SPLITTING);
  const w = world(t, { identity: REPO, registry });
  rule(w, splitting);
  const { data } = await w.run(["--categories", "pull-requests", "--questions"]);
  assert.deepEqual(data.questions.filter((item) => item.id.startsWith("overlap.")).map((item) => [item.id, item.key]), [["overlap.pr-splitting", "splitting.guide"]]);
  await w.run(["--answers", w.answer(["overlap.pr-splitting", "yours"])]);
  assert.equal(w.layer("repo").set["splitting.guide"], "off");
  await w.run(["--answers", w.answer(["overlap.pr-splitting", "calmer"])]);
  assert.equal(w.layer("repo").set["splitting.guide"], "on");
});

test("the review topic needs a change host: without one it is neither listed nor answerable; with one, yours turns Calmer's review requests off", async (t) => {
  const w = world(t, { identity: REPO, registry: withRows(fullRegistry(), REVIEW) });
  rule(w, "Every change needs a code review from the owners and must be approved.\n");
  assert.equal((await w.run(["--categories", "review", "--questions"])).exit, 2);
  assert.equal((await w.run(["--answers", w.answer(["overlap.review", "yours"])])).exit, 2);
  await w.run(["--layer", "global", "--answers", w.answer(["Q1.1", "pr-only"])]);
  const [overlap] = (await w.run(["--categories", "review", "--questions"])).data.questions;
  assert.deepEqual([overlap.id, overlap.category, overlap.key], ["overlap.review", "review", "review.enabled"]);
  assert.equal((await w.run(["--answers", w.answer(["overlap.review", "yours"])])).exit, 0);
  assert.equal(w.layer("repo").set["review.enabled"], false);
  await w.run(["--answers", w.answer(["overlap.review", "calmer"])]);
  assert.equal(w.layer("repo").set["review.enabled"], true);
});

test("an overlap answer is checked against the layer: a key the layer may not hold is refused", async (t) => {
  const registry = withRows(realRegistry(), { ...SPLITTING, layers: ["global"] });
  const w = world(t, { identity: REPO, registry });
  rule(w, "Prefer small pull requests.\n");
  assert.deepEqual(overlapIds(await w.run(["--categories", "pull-requests", "--questions"])), []);
  assert.equal((await w.run(["--answers", w.answer(["overlap.pr-splitting", "yours"])])).exit, 2);
  assert.deepEqual(overlapIds(await w.run(["--layer", "global", "--categories", "pull-requests", "--questions"])), ["overlap.pr-splitting"]);
});

test("the regular question for the same key waits for the answer Calmer at the who-decides question", async (t) => {
  const w = world(t, { identity: REPO });
  rule(w, BRANCH_RULE);
  const { data } = await w.run(["--categories", "pull-requests", "--questions"]);
  const byId = Object.fromEntries(data.questions.map((item) => [item.id, item]));
  assert.deepEqual(byId["Q3.4"].when, { question: "overlap.branch-names", options: ["calmer"] });
  assert.deepEqual(byId["Q3.4.1"].when, { question: "Q3.4", options: ["custom"] });
  assert.equal(byId["Q3.5"].when, undefined);
  assert.ok(data.questions.findIndex((item) => item.id === "overlap.branch-names") < data.questions.findIndex((item) => item.id === "Q3.4"));
  const quiet = world(t, { identity: REPO });
  const bare = (await quiet.run(["--categories", "pull-requests", "--questions"])).data.questions;
  assert.equal(bare.find((item) => item.id === "Q3.4").when, undefined);
});

test("an overlap question is overridden when the layer already holds its key, and a scan reads no more than the allowlist", async (t) => {
  const w = world(t, { identity: REPO });
  rule(w, BRANCH_RULE);
  put(join(w.account, ".claude", "settings.json"), '{"note": "Branch names use type/KEY"}');
  put(join(w.account, ".codex", "auth.json"), '{"note": "Branch names use type/KEY"}');
  const first = (await w.run(["--categories", "pull-requests", "--questions"])).data.questions[0];
  assert.equal(first.overridden, false);
  assert.equal(first.quotes.length, 1);
  await w.run(["--answers", w.answer(["overlap.branch-names", "yours"])]);
  assert.equal((await w.run(["--categories", "pull-requests", "--questions"])).data.questions[0].overridden, true);
});
