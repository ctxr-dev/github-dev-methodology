import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { outcomeCopyCheck, reviewerChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/outcomes-attention.mjs";
import { REPO_ROOT, SCRIPTS } from "./lib/world.mjs";

const SKILL = join(REPO_ROOT, "plugins/calmer/skills/calmer");
const files = (dir, test) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(join(dir, entry.name), test) : test(entry.name) ? [join(dir, entry.name)] : []));
const RAW_READS = [/gh\s+pr\s+view\b[^\n]*--comments/, /--json\s+[^\n]*\b(?:comments|reviews)\b/, /gh\s+api\s+\S*\/(?:comments|reviews)\b/];

test("doctor names a reviewer with no id and passes one that has it", () => {
  const lines = reviewerChecks({ reviewers: { a: { id: "" }, b: { id: "u1" }, c: {} } });
  assert.deepEqual(lines.map((line) => [line.id, line.level]), [["review.a", "fail"], ["review.b", "ok"], ["review.c", "fail"]]);
  assert.match(lines[0].message, /calmer init/);
  assert.equal(outcomeCopyCheck().level, "ok");
});

test("skill files never read comments or reviews raw, and the rule sees every spelling", () => {
  for (const text of ["gh pr view 7 --comments", "gh pr view 7 --json comments", "gh pr view 7 --json title,reviews", "gh api repos/o/r/pulls/7/comments", "gh api repos/o/r/pulls/7/reviews"]) {
    assert.ok(RAW_READS.some((rule) => rule.test(text)), text);
  }
  const found = files(SKILL, (name) => name.endsWith(".md")).filter((path) => RAW_READS.some((rule) => rule.test(readFileSync(path, "utf8"))));
  assert.deepEqual(found.map((path) => relative(REPO_ROOT, path)), []);
});

test("the watch core derives no event and no needs_you", (t) => {
  const dir = join(SCRIPTS, "core", "watch");
  if (!existsSync(dir)) return t.skip("core/watch has not landed yet: the integration pass runs this scan");
  const found = files(dir, (name) => name.endsWith(".mjs")).filter((path) => /\bneeds_you\b|\bevent\s*[:=]/.test(readFileSync(path, "utf8")));
  assert.deepEqual(found.map((path) => relative(REPO_ROOT, path)), []);
});

test("the pure outcome files name no host", () => {
  const pure = [join(SCRIPTS, "core/attention.mjs"), join(SCRIPTS, "core/outcomes.mjs"), join(SCRIPTS, "core/round.mjs"), join(SCRIPTS, "core/posted-text.mjs"), ...files(join(SCRIPTS, "core/outcomes"), (name) => name.endsWith(".mjs") && !name.startsWith("round-") && name !== "reply.mjs")];
  assert.ok(pure.length > 10);
  assert.deepEqual(pure.filter((path) => /github|\bgh\b/i.test(readFileSync(path, "utf8"))).map((path) => relative(REPO_ROOT, path)), []);
});
