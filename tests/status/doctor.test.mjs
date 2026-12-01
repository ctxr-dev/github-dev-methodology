import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { load } from "./lib/paths.mjs";

const { statusContextSplitChecks, MAX_LISTED } = await load("core/doctor-checks/status-context-split.mjs");
const { buildSessionContext, MAX_SPLITTING_LINES } = await load("core/context/session.mjs");
const { guideLines } = await load("core/size/guide.mjs");

const world = (t, files = {}, account = {}) => {
  const base = mkdtempSync(join(tmpdir(), "doctor-split-"));
  const root = join(base, "repo");
  const accountHome = join(base, "account");
  for (const [folder, set] of [[root, files], [accountHome, account]]) {
    for (const [name, text] of Object.entries(set)) {
      mkdirSync(join(folder, name, ".."), { recursive: true });
      writeFileSync(join(folder, name), text);
    }
  }
  mkdirSync(root, { recursive: true });
  mkdirSync(accountHome, { recursive: true });
  return { root, accountHome };
};
const snapshot = (dir) => readdirSync(dir, { recursive: true }).sort().map((name) => `${name}:${statSync(join(dir, name)).mtimeMs}`);
const messages = (checks) => checks.map((check) => check.message);

test("a rule in AGENTS.md that says one PR per pair of scenarios is listed, and no file is changed", (t) => {
  const { root, accountHome } = world(t, { "AGENTS.md": "# Rules\nWe split work: one PR per pair of scenarios.\nUse tabs.\n" });
  const before = snapshot(root);
  const checks = statusContextSplitChecks({ root, accountHome });
  assert.deepEqual(messages(checks), ["AGENTS.md:2: We split work: one PR per pair of scenarios. (Calmer gives way to this rule)"]);
  assert.deepEqual(checks.map((check) => [check.id, check.level]), [["size-rule", "ok"]]);
  assert.deepEqual(snapshot(root), before);
});

test("rules of CONTRIBUTING.md and of every pull request template are listed with their place", (t) => {
  const { root, accountHome } = world(t, {
    "CONTRIBUTING.md": "Keep pull requests under 300 lines.\n",
    ".github/pull_request_template.md": "## Size\nIs this PR small enough to read in one sitting?\n",
    ".github/PULL_REQUEST_TEMPLATE/bug.md": "Split big PRs into slices.\n",
    "docs/CONTRIBUTING.md": "Pull requests of more than 20 files need a reason.\n",
  });
  const found = messages(statusContextSplitChecks({ root, accountHome })).map((line) => line.split(" ")[0]);
  assert.deepEqual(found.sort(), [".github/PULL_REQUEST_TEMPLATE/bug.md:1:", ".github/pull_request_template.md:2:", "CONTRIBUTING.md:1:", "docs/CONTRIBUTING.md:1:"]);
});

test("a skill named like split or stack is read, in the repository and in the account, and Calmer's own skills are not", (t) => {
  const { root, accountHome } = world(t, {
    ".claude/skills/stack-prs/SKILL.md": "---\nname: stack-prs\n---\nKeep each PR to one layer and small.\n",
    ".agents/skills/deploy/SKILL.md": "Keep each PR small.\n",
    ".claude/skills/calmer-split/SKILL.md": "Keep each PR small.\n",
  }, {
    ".claude/skills/team-split/SKILL.md": "Never open a pull request of more than 400 lines.\n",
    ".codex/skills/calmer/SKILL.md": "Keep each PR small.\n",
  });
  const found = messages(statusContextSplitChecks({ root, accountHome }));
  assert.equal(found.length, 2, found.join("\n"));
  assert.ok(found.some((line) => line.startsWith(".claude/skills/stack-prs/SKILL.md:4:")));
  assert.ok(found.some((line) => line.startsWith("~/.claude/skills/team-split/SKILL.md:1:")));
});

test("with no rule anywhere one ok line says that Calmer's default applies", (t) => {
  const { root, accountHome } = world(t, { "AGENTS.md": "Use tabs.\n", "README.md": "Keep each PR small.\n" });
  assert.deepEqual(statusContextSplitChecks({ root, accountHome }), [{ id: "size-rule", level: "ok", message: "no rule about pull request size was found in your own files, so Calmer's default applies" }]);
});

test("a missing account folder, an unreadable entry and a file over 200 KB are skipped without an error", (t) => {
  const { root } = world(t, { "AGENTS.md": `Keep each PR small.\n${"x".repeat(250_000)}`, "CONTRIBUTING.md": "Keep each PR small.\n" });
  mkdirSync(join(root, ".github", "pull_request_template.md"), { recursive: true });
  const found = messages(statusContextSplitChecks({ root, accountHome: join(root, "..", "no-account") }));
  assert.deepEqual(found.map((line) => line.split(" ")[0]), ["CONTRIBUTING.md:1:"]);
});

test("more than the listing limit is cut and says how many more there are", (t) => {
  const lines = Array.from({ length: MAX_LISTED + 5 }, (_, index) => `Rule ${index}: keep each PR small.`).join("\n");
  const { root, accountHome } = world(t, { "AGENTS.md": lines });
  const checks = statusContextSplitChecks({ root, accountHome });
  assert.equal(checks.length, MAX_LISTED + 1);
  assert.equal(checks.at(-1).message, "and 5 more rules that are not listed here");
});

test("a rule with control characters is listed on one line with the characters escaped", (t) => {
  const { root, accountHome } = world(t, { "AGENTS.md": "Keep each PR small.\u001b[2J\u202e forged\n" });
  const [check] = statusContextSplitChecks({ root, accountHome });
  assert.equal(/[\u0000-\u001f\u007f\u202e]/.test(check.message), false, JSON.stringify(check.message));
  assert.match(check.message, /\\u001b/);
});

test("the session context carries at most two lines about splitting, and none when the guide is off", () => {
  const on = buildSessionContext({ active: true, splitting: [...guideLines("on"), "a third line about splitting", "a fourth line about splitting"] }).text.split("\n");
  assert.equal(MAX_SPLITTING_LINES, 2);
  assert.equal(on.filter((line) => /split/i.test(line)).length, 2);
  assert.equal(on.some((line) => line.startsWith("a third")), false);
  const off = buildSessionContext({ active: true, splitting: guideLines("off") }).text;
  assert.doesNotMatch(off, /split|size warning|rules come first/i);
});
