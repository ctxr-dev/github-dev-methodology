import assert from "node:assert/strict";
import { test } from "node:test";
import { answers, ok } from "../../e2e/scenarios/lib/cli.mjs";
import { SLUG, pullWorld, reviewerAnswers } from "../../e2e/scenarios/lib/pulls.mjs";

const lineCount = (text, pattern) => text.split("\n").filter((line) => pattern.test(line)).length;

test("a real doctor run on a temp home names a reviewer with no id exactly once", (t) => {
  const world = pullWorld(t);
  const repo = world.repo(SLUG);
  world.gh.update((w) => { delete w.reviewDirectory.users.dana; });
  ok(world.calmer(["init", "--answers", answers(["Q1.1", "pr-only"])], { cwd: repo.dir }), "init with the pull request profile");
  ok(world.calmer(["init", "--answers", answers(["Q4.1", "reviewers"], ...reviewerAnswers([{ kind: "human", who: "dana" }]))], { cwd: repo.dir }), "init with a reviewer that GitHub cannot resolve");
  const doctor = world.calmer(["doctor"], { cwd: repo.dir });
  const text = doctor.stdout + doctor.stderr;
  assert.equal(lineCount(text, /\bdana\b.*has no id/), 1, text);
  assert.equal(lineCount(text, /reviewer "dana" has no id, so it is unavailable: run calmer init and add the reviewer again, which stores its id/), 1, text);
});
