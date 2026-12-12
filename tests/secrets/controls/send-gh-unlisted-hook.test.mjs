import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { hookWorld, judge } from "../../launcher/lib/hook-world.mjs";
import { SEED } from "../../seams/lib/masker.mjs";

const ruleOf = (answer) => /^([a-z0-9-]+):/.exec(answer.r ?? "")?.[1] ?? null;

async function seededWorld(t) {
  const world = await hookWorld(t);
  writeFileSync(join(world.worktree, "t.txt"), `note ${SEED}\n`);
  writeFileSync(join(world.worktree, "clean.txt"), "clean\n");
  mkdirSync(join(world.worktree, "sub"));
  return world;
}

const SECRET_FORMS = [
  `gh discussion create --repo o/r --category General --title x --body "note ${SEED}"`,
  `gh discussion create --title "note ${SEED}" --body x`,
  `gh discussion comment 5 --body="note ${SEED}"`,
  "gh discussion comment 5 -F t.txt",
  "gh discussion edit 5 --body-file t.txt",
  `gh project item-create 1 --owner o --title "note ${SEED}"`,
  `gh project item-edit --id 1 --field-id 2 --text "note ${SEED}"`,
  `gh project field-create 1 --owner o --name "note ${SEED}" --data-type TEXT`,
  `gh label create x --description "note ${SEED}"`,
  `gh label create "note ${SEED}"`,
  `gh label edit x -d "note ${SEED}"`,
  "gh agent-task create -F t.txt",
  `gh agent-task create "note ${SEED}"`,
  `gh workflow run ci.yml -f note="note ${SEED}"`,
  `gh workflow run ci.yml -F note=@t.txt`,
  `gh variable set NAME --body "note ${SEED}"`,
  `gh codespace create --display-name "note ${SEED}"`,
  `gh -R o/r label create x -d "note ${SEED}"`,
  `FOO=1 gh label create x -d "note ${SEED}"`,
  `timeout 5 gh label create x -d "note ${SEED}"`,
  `gh nosuchverb "note ${SEED}"`,
  "gh label create x -d t.txt",
];

const CLEAN_FORMS = [
  "gh label create x -d clean",
  "gh discussion create --title x --body hi",
  "gh discussion comment 5 -F clean.txt",
  "gh project item-create 1 --owner o --title x",
  "gh pr view 5",
  "gh label list",
  "gh run watch 5",
  "gh discussion list",
  "gh repo view o/r",
];

test("a seeded token in the text or in a file of a gh call no send row lists is denied as a secret on Claude and Codex", async (t) => {
  const world = await seededWorld(t);
  for (const client of ["claude", "codex"]) {
    for (const command of SECRET_FORMS) {
      const answer = await judge(world, client, command);
      assert.equal(answer.d, "deny", `${client}: ${command}: ${answer.r}`);
      assert.equal(ruleOf(answer), "send-secret", `${client}: ${command}: ${answer.r}`);
      assert.ok(!String(answer.r).includes(SEED), command);
    }
  }
});

test("a clean text, a clean file and a read of a gh call are not stopped by the scan", async (t) => {
  const world = await seededWorld(t);
  for (const command of CLEAN_FORMS) {
    const answer = await judge(world, "claude", command);
    assert.equal(answer.d, "allow", `${command}: ${answer.r}`);
  }
});

test("a body read from standard input or an unreadable file of a gh call no row lists asks as an unresolved carrier", async (t) => {
  const world = await seededWorld(t);
  for (const command of ["gh discussion create --title x --body-file -", "gh discussion comment 5 -F - < clean.txt", "gh label create x -d @missing.txt", "gh discussion comment 5 -F 'sub/*.txt'"]) {
    const answer = await judge(world, "claude", command);
    assert.equal(answer.d, "ask", `${command}: ${answer.r}`);
    assert.equal(ruleOf(answer), "send-contextual", `${command}: ${answer.r}`);
    assert.match(answer.r, /could not read part of this text/, command);
  }
});

test("a gh stdin body of a listed send gets the unresolved-carrier reason, not the lock reason", async (t) => {
  const world = await seededWorld(t);
  for (const command of ["gh issue comment 5 -F -", "gh issue comment 5 -F - < clean.txt", "gh pr comment 5 --body-file - < clean.txt", "gh issue create --body-file - < clean.txt", "gh pr create -F - < clean.txt"]) {
    const answer = await judge(world, "claude", command);
    assert.equal(answer.d, "ask", `${command}: ${answer.r}`);
    assert.equal(ruleOf(answer), "send-contextual", `${command}: ${answer.r}`);
    assert.match(answer.r, /could not read part of this text/, command);
  }
});
