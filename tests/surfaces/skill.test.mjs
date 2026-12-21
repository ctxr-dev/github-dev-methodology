import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { EVERYDAY, MAINTENANCE } from "../../plugins/calmer/skills/calmer/scripts/commands/help.mjs";
import { proseProblems } from "../../plugins/calmer/skills/calmer/scripts/core/prose-claims/gate.mjs";
import { productForms } from "../../plugins/calmer/skills/calmer/scripts/core/prose-claims/forms.mjs";
import { quickReferenceForms } from "../../plugins/calmer/skills/calmer/scripts/core/prose-claims/quick-reference.mjs";
import { REPO_ROOT } from "../seams/lib/tmp.mjs";

const SKILL_DIR = join(REPO_ROOT, "plugins/calmer/skills/calmer");
const read = (path) => readFileSync(join(SKILL_DIR, path), "utf8");
const skill = read("SKILL.md");
const forms = productForms({ commandsDir: join(SKILL_DIR, "scripts/commands"), everyday: EVERYDAY, maintenance: MAINTENANCE, extra: ["help", "split"] });

const mentions = (text, ...phrases) => phrases.filter((phrase) => !text.toLowerCase().includes(phrase.toLowerCase()));

test("the skill and every reference pass the prose gate: no client-only tool, no raw read, no bad commit, no dead command or path, tiers kept, cap kept", () => {
  assert.deepEqual(proseProblems({ skillDir: SKILL_DIR, forms, everyday: EVERYDAY, maintenance: MAINTENANCE }), []);
});

test("the quick reference lists the six commands that were missing, and no maintenance command", () => {
  const listed = quickReferenceForms(skill).join("\n");
  for (const form of ["merge", "pr check", "pr round", "pr read"]) assert.ok(listed.includes(form), form);
  for (const form of ["iterations", "stack status"]) assert.ok(!listed.includes(form), form);
  assert.deepEqual(mentions(read("references/maintenance.md"), "calmer iterations extend", "calmer stack status"), []);
});

test("the maintenance reference says that config move prints a preview and moves nothing until it runs again with the preview id", () => {
  const line = read("references/maintenance.md").split("\n").find((entry) => entry.includes("calmer config move"));
  assert.ok(line, "no config move line");
  assert.deepEqual(mentions(line, "prints a preview and moves nothing", "--apply <preview-id>", "only after the user agrees"), []);
});

test("the skill names the ordered reviewer answer list, and the reference gives its order and its refusals", () => {
  assert.ok(skill.includes("references/questions.md") && skill.includes("ordered answer list for reviewers"));
  const questions = read("references/questions.md");
  assert.deepEqual(mentions(questions, "ordered answer list", "Q4.2", "Q4.3", "Q4.4", "Q4.5", "Q4.6", "Q4.6.1", "ends one reviewer", "nothing", "twice"), []);
});

test("the question rules are in the skill: native tool, main thread, option limits, first page, numbered list, English ids", () => {
  assert.deepEqual(mentions(skill, "the client's own question tool", "calmer init", "Subagents cannot ask", "main thread", "2 to 4", "12 characters", "2 to 3", "Plan mode", "OMP has none", "More choices", "numbered list", "English option ids"), []);
});

test("the always-rules and the denial handling are in the skill", () => {
  assert.deepEqual(mentions(skill, "Approve a review or dismiss one", "Force-push", "--no-verify", "empty commit", "already posted", "permissions.resolve_person_threads", "always asks", "calmer pr round"), []);
  assert.deepEqual(mentions(skill, "the hook denied it", "the exact command you tried", "run the same command yourself in a terminal", "Try nothing else", "calmer secrets scan <id>", "Never run `calmer config guard off` or `calmer secrets off`", "their own terminal"), []);
});

test("the round loop, the posted-text style, the safe reads and the verbatim rule are in the skill and its references", () => {
  assert.deepEqual(mentions(skill, "calmer pr read <n> --threads", "Never read them with `gh` yourself", "-m", "-F <file>", "heredoc", "exactly as Calmer printed it", "no capitals for emphasis", "plain-language skill"), []);
  assert.deepEqual(mentions(read("references/review-round.md"), "one push", "calmer pr round", "same cause twice", "A person's red review beats a bot", "200 characters", "{commit <sha>}"), []);
});

test("the skill carries the worktree-first rule and the one invocation form", () => {
  assert.deepEqual(mentions(skill, "node <skill-dir>/scripts/calmer.mjs", "every edit, test and commit in that worktree", "never turn the guard off"), []);
});

test("a skill with its denial rule cut out fails the rule test", () => {
  const cut = skill.replace("Try nothing else", "Do what you like");
  assert.deepEqual(mentions(cut, "Try nothing else"), ["Try nothing else"]);
});

test("the skill gives the agent the tracker rules: use the user's own tracker tool, stay read-only, ask for a new login, put a time limit on every external command, check site and project against the hint", () => {
  const section = skill.split(/^## /m).find((part) => part.startsWith("Tracker"));
  assert.ok(section, "the skill has no Tracker section");
  assert.deepEqual(mentions(section, "whatever tracker tool the user has", "help, its docs and its real output", "read-only", "unless the user's own rules say otherwise", "log in again", "time limit on every external command", "site and the project", "hint"), []);
});

test("the review round reference documents the three wake wrappers per client, and says that Calmer builds none", () => {
  const round = read("references/review-round.md");
  assert.deepEqual(mentions(round, "ScheduleWakeup", "`async`", "`notify`", "bounded", "Calmer builds no wake-up command"), []);
  assert.deepEqual(forms.filter((form) => /wake/i.test(form)), []);
});

test("the skill and the round reference say that exit 3 is also the agent's own turn when the last line names a red, a conflict or a stale approval and has no waiting text", () => {
  const line = skill.split("\n").find((entry) => /^\d+\. Run `calmer pr watch <pr> --bounded 540`/.test(entry));
  assert.ok(line, "no watch line in the skill");
  assert.deepEqual(mentions(line, "a red, a conflict or a stale approval", "(waiting ...)", "your own turn", "Exit 1 means stop and report"), []);
  const round = read("references/review-round.md");
  assert.deepEqual(mentions(round, "returns at once with exit 3", "a red, a conflict or a stale approval", "(waiting ...)", "Act on it, then call the watch again"), []);
});

test("the skill merge step says that never is denied by the hook and refused by the command with exit 1, and that scoped out of scope asks and merges on a yes", () => {
  const line = skill.split("\n").find((entry) => /^\d+\. On green run `calmer merge <pr>`/.test(entry));
  assert.ok(line, "no merge line in the skill");
  assert.deepEqual(mentions(line, "Under `never` the hook denies it", "merging is switched off here", "exits 1", "out of scope the hook asks", "merges on a yes"), []);
  assert.ok(!line.includes("says the pull request is ready"), "the merge line promises a hand-off that Calmer never prints");
});

test("the maintenance reference says that guard on switches both the locks and the secret checks back on (D739, D1054)", () => {
  const line = read("references/maintenance.md").split("\n").find((entry) => entry.includes("calmer config guard on"));
  assert.ok(line, "no guard line in the maintenance reference");
  assert.deepEqual(mentions(line, "`calmer config guard on` switches both the locks and the secret checks back on", "refuse under a client"), []);
});

test("the skill and the round reference say that exit 0 from the watch can mean a person or a team has the pull request, and that nothing is left for the agent", () => {
  const line = skill.split("\n").find((entry) => /^\d+\. Run `calmer pr watch <pr> --bounded 540`/.test(entry));
  assert.ok(line, "no watch line in the skill");
  assert.deepEqual(mentions(line, "Exit 0 means done or a person or a team has it", "waits on", "nothing for you yet", "do not call the watch again"), []);
  const round = read("references/review-round.md");
  assert.deepEqual(mentions(round, "every pending outcome is a person or a team", "waits on", "nothing for you yet", "releases the lease"), []);
});

test("the skill and the round reference say that an exit 3 at once on review_pending means a gate bot that timed out or a person nobody asked, and that request-reviews is the move", () => {
  const line = skill.split("\n").find((entry) => /^\d+\. Run `calmer pr watch <pr> --bounded 540`/.test(entry));
  assert.ok(line, "no watch line in the skill");
  assert.deepEqual(mentions(line, "comes back at once with `review_pending`", "a gate bot did not answer in time", "a person nobody asked", "run `calmer pr request-reviews <pr>`", "then call the watch again"), []);
  const round = read("references/review-round.md");
  assert.deepEqual(mentions(round, "returns at once with `review_pending`", "a gate bot did not answer in time", "a person nobody asked", "run `calmer pr request-reviews <pr>`", "then call the watch again", "only when every pending person or team was asked"), []);
  const reference = skill.split("\n").find((entry) => entry.startsWith("- `calmer pr request-reviews <pr>`"));
  assert.ok(reference, "no request-reviews line in the quick reference");
  assert.deepEqual(mentions(reference, "a gate bot that timed out", "a person nobody asked"), []);
});
