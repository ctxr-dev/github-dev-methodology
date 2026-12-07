import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { SCRIPTS, inputOf } from "./lib/world.mjs";

const SKILL = join(SCRIPTS, "..");
const OLD = "b".repeat(40);
const at = (iso) => iso;

function stage(mutation) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "outcomes-mutant-")));
  cpSync(join(SKILL, "scripts", "core"), join(root, "scripts", "core"), { recursive: true });
  cpSync(join(SKILL, "assets"), join(root, "assets"), { recursive: true });
  if (mutation !== undefined) {
    const path = join(root, "scripts", "core", mutation.file);
    const source = readFileSync(path, "utf8");
    assert.equal(source.split(mutation.from).length - 1, 1, "the mutated text must appear once in " + mutation.file);
    writeFileSync(path, source.replace(mutation.from, () => mutation.to));
  }
  return { load: (name) => import(pathToFileURL(join(root, "scripts", "core", name)).href), drop: () => rmSync(root, { recursive: true, force: true }) };
}

const dana = { id: "u2", login: "dana", kind: "human", association: "member", writeAccess: true };
const bot = { id: "b1", login: "reviewer[bot]", kind: "bot", association: "none", writeAccess: false };
const review = (author, state, sha, when) => ({ author, state, sha, at: at(when) });
const attentionOf = async (loaded, testCase) => (await loaded("attention.mjs")).attention(inputOf(testCase));

const MUTANTS = [
  {
    name: "dropping the human-red veto", file: "attention.mjs",
    from: 'outcome.state === "red_blocking" && outcome.reason !== "check_action_required");', to: 'outcome.state === "red_blocking" && outcome.kind !== "human" && outcome.reason !== "check_action_required");',
    scenario: async (load) => (await attentionOf(load, { patch: { reviews: [review(dana, "changes_requested", OLD, "2026-12-01T08:00:00.000Z"), review(bot, "approved", "a".repeat(40), "2026-12-01T09:30:00.000Z")] }, reviewers: { dana: "@dana", "bot-advisory": "@bot-advisory" } })).verdict,
    expected: "agent",
  },
  {
    name: "dropping the sha binding of an approval", file: "outcomes/reviewer.mjs",
    from: 'if (decisive.sha === snapshot.headSha) return record(mapSignal("review.approved", { head: "current" }), { person });', to: 'if (decisive.sha) return record(mapSignal("review.approved", { head: "current" }), { person });',
    scenario: async (load) => (await attentionOf(load, { patch: { reviews: [review(dana, "approved", OLD, "2026-12-01T08:00:00.000Z")] }, reviewers: { dana: "@dana" } })).reason,
    expected: "approval_stale",
  },
  {
    name: "counting a timeout as green", file: "outcomes/table.mjs",
    from: '"timed_out", "review_skipped")', to: '"green", "review_skipped")',
    scenario: async (load) => (await attentionOf(load, { patch: { requested: [{ who: bot, at: "2026-12-01T09:10:00.000Z" }] }, reviewers: { "bot-advisory": "@bot-advisory" } })).outcomes[1].state,
    expected: "timed_out",
  },
  {
    name: "counting neutral as success on an automatic path", file: "outcomes/scoped.mjs",
    from: 'row.state === "completed" && row.result === "success"', to: 'row.state === "completed" && ["success", "neutral", "skipped"].includes(row.result)',
    scenario: async (load) => (await attentionOf(load, { patch: { author: "@dependabot", headPushedAt: "2026-11-10T09:00:00.000Z", review: { pushRecordedAt: "2026-11-10T09:00:00.000Z" }, checks: [{ name: "test", required: true, state: "completed", result: "neutral", attempt: 1, failureClass: null }] }, authority: "scoped", policy: { scoped: { update: "patch" } } })).needs_you,
    expected: true,
  },
  {
    name: "accepting a bare reference", file: "posted-text.mjs",
    from: "for (const rule of [...rules.bareReferences, ...rules.autolinkForms])", to: "for (const rule of [...rules.autolinkForms])",
    scenario: async (load) => {
      const { checkPostedText, loadPostedStyle, postedRules } = await load("posted-text.mjs");
      return (await checkPostedText("Not changed: see abc1234def.", postedRules(loadPostedStyle(), "reply"), { repoUrl: "https://github.com/o/r", assertSendable: async () => {} })).ok;
    },
    expected: false,
  },
];

for (const mutant of MUTANTS) {
  test("mutation proof: " + mutant.name, async () => {
    const clean = stage();
    const mutated = stage(mutant);
    try {
      assert.deepEqual(await mutant.scenario(clean.load), mutant.expected, "the scenario must pass on the real code");
      assert.notDeepEqual(await mutant.scenario(mutated.load), mutant.expected, "the scenario must fail on the mutant");
    } finally {
      clean.drop();
      mutated.drop();
    }
  });
}
