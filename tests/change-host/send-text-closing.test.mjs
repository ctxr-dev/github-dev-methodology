import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { SEED } from "../seams/lib/masker.mjs";
import { hookWorld, judge } from "../launcher/lib/hook-world.mjs";
import { forms } from "./guard-rows.mjs";

const ruleOf = (answer) => /^([a-z-]+):/.exec(answer.r ?? "")?.[1] ?? null;

const CLOSING_IDS = ["gh-issue-close", "gh-issue-reopen", "gh-pr-close", "gh-pr-reopen", "gh-pr-merge", "gh-pr-merge-auto"];

const CLOSING_FORMS = [
  `gh issue close 7 -c "note ${SEED}"`,
  `gh issue close 7 --comment "note ${SEED}"`,
  `gh issue close 7 --comment="note ${SEED}"`,
  `gh pr close 7 -c "note ${SEED}"`,
  `gh issue reopen 7 -c "note ${SEED}"`,
  `gh pr reopen 7 -c "note ${SEED}"`,
  `gh pr merge 7 -sb "note ${SEED}"`,
  `gh pr merge 7 -b "note ${SEED}"`,
  `gh pr merge 7 --body "note ${SEED}"`,
  `gh pr merge 7 --subject "note ${SEED}"`,
  `gh pr merge 7 -t "note ${SEED}"`,
  `gh pr merge 7 --auto -b "note ${SEED}"`,
  "gh pr merge 7 --body-file t.txt",
  "gh pr merge 7 -F t.txt",
];

test("the six gh rows that close, reopen or merge are send rows, so their comment, subject and body are scanned", () => {
  for (const id of CLOSING_IDS) assert.equal(forms().find((row) => row.id === id)?.send, true, id);
});

test("a seeded token in the comment, subject or body of a close, reopen or merge is denied as a secret on Claude and Codex", async (t) => {
  const world = await hookWorld(t);
  writeFileSync(join(world.worktree, "t.txt"), `note ${SEED}\n`);
  for (const client of ["claude", "codex"]) {
    for (const command of CLOSING_FORMS) {
      const answer = await judge(world, client, command);
      assert.equal(answer.d, "deny", `${client}: ${command}: ${answer.r}`);
      const rule = ruleOf(answer);
      assert.ok(rule === "send-secret" || (client === "codex" && rule.startsWith("lock-")), `${client}: ${command}: ${answer.r}`);
      assert.ok(!String(answer.r).includes(SEED), command);
    }
  }
});

test("a clean comment or body of a close, reopen or merge is not stopped by the scan", async (t) => {
  const world = await hookWorld(t);
  writeFileSync(join(world.worktree, "clean.txt"), "clean\n");
  mkdirSync(join(world.worktree, "sub"));
  for (const command of ["gh issue close 7 -c done", "gh pr close 7 --comment 'superseded'", "gh pr reopen 7 -c back", "gh pr merge 7 -sb 'tidy'", "gh pr merge 7 --body-file clean.txt"]) {
    const answer = await judge(world, "claude", command);
    assert.notEqual(ruleOf(answer), "send-secret", `${command}: ${answer.r}`);
  }
});
