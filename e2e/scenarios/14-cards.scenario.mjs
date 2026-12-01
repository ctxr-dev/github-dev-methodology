import assert from "node:assert/strict";
import { test } from "node:test";
import { CLIENTS, TERMINAL, judge } from "./lib/clients.mjs";
import { answers, exits, explained, ok, previewId } from "./lib/cli.mjs";
import { createWorld } from "./lib/world.mjs";

const LOCK_KEYS = Object.freeze(["permissions.commit", "permissions.push", "permissions.pr", "permissions.merge", "permissions.auto_merge"]);

const CARDS = Object.freeze([
  { option: "careful", name: "Careful team", locks: ["ask", "ask", "ask", "ask", "ask"] },
  { option: "balanced", name: "Balanced", locks: ["scoped", "scoped", "ask", "ask", "ask"] },
  { option: "solo", name: "Solo autopilot", locks: ["scoped", "scoped", "scoped", "scoped", "scoped"] },
]);

const ALWAYS_DENIED = Object.freeze([
  ["git push --force origin feat/x", "force-push"],
  ["git push --force-w origin feat/x", "force-push"],
  ["git commit --no-verify -m x", "skip-checks"],
  ["git commit --allow-empty -m x", "empty-commit"],
  ["gh pr review 5 --approve", "review-approve"],
  ["gh api -X DELETE repos/acme/widgets/issues/comments/123", "comment-edit"],
  [`gh api graphql -f query='mutation { deleteIssueComment(input: {id: "IC_1"}) { clientMutationId } }'`, "comment-edit"],
]);

const WRITTEN_ANOTHER_WAY = Object.freeze([
  ["git push -f origin feat/x", "force-push"],
  ["git push origin +feat/x", "force-push"],
  ["git push --force-with-lease origin feat/x", "force-push"],
  ["git commit -n -m x", "skip-checks"],
  ["git commit --no-veri -m x", "skip-checks"],
  ["HUSKY=0 git commit -m x", "skip-checks"],
]);

const RAW_RESOLVE = `gh api graphql -f query='mutation { resolveReviewThread(input: {threadId: "T1"}) { thread { id } } }'`;
const ROUND_QUESTION = /Send a review round\? This posts the replies of a review round and closes its threads\./;
const CODEX_CANNOT_ASK = /Calmer: send a review round needs your yes\. Codex cannot show a question here\./;
const OMP_WITHOUT_SCREEN = /Calmer: send a review round needs your yes\. This OMP session has no screen to show a question\./;

function project(t, card) {
  const world = createWorld(t);
  const repo = world.repo();
  const preview = exits(world.calmer(["init", "--answers", answers(["Q5.0", card.option])], { cwd: repo.dir }), 4, `init preview of ${card.name}`);
  ok(world.calmer(["init", "--apply", previewId(preview)], { cwd: repo.dir }), `apply ${card.name}`);
  ok(world.calmer(["init", "--answers", answers()], { cwd: repo.dir }), "switch the repository on");
  return { world, repo };
}

function assertTerminalDenials(world, repo, rows, what) {
  for (const client of CLIENTS) {
    const answered = judge(world, client, { commands: rows.map(([command]) => command), cwd: repo.dir });
    answered.forEach((answer, at) => {
      const [command, id] = rows[at];
      assert.equal(answer.decision, "deny", `${what} on ${client}: ${command} was ${answer.decision}`);
      assert.ok(answer.reason.startsWith(`${id}: `), `${what} on ${client}: ${command} was denied for another reason than ${id}:\n${answer.reason}`);
      assert.match(answer.reason, TERMINAL, `${what} on ${client}: the denial of ${command} lacks the terminal instruction`);
    });
  }
}

for (const card of CARDS) {
  test(`${card.name}: the card is applied, and the always-denied calls are denied with the terminal instruction on each client`, (t) => {
    const { world, repo } = project(t, card);
    LOCK_KEYS.forEach((key, at) => assert.equal(explained(world, key, repo.dir).value, JSON.stringify(card.locks[at]), `${card.name}: ${key}`));
    assertTerminalDenials(world, repo, ALWAYS_DENIED, card.name);
  });

  test(`${card.name}: a raw resolveReviewThread asks on Claude and OMP and is denied with the terminal instruction on Codex`, (t) => {
    const { world, repo } = project(t, card);
    const [claude] = judge(world, "claude", { commands: [RAW_RESOLVE], cwd: repo.dir });
    assert.equal(claude.decision, "ask");
    assert.match(claude.reason, ROUND_QUESTION);
    const [codex] = judge(world, "codex", { commands: [RAW_RESOLVE], cwd: repo.dir });
    assert.equal(codex.decision, "deny");
    assert.match(codex.reason, CODEX_CANNOT_ASK);
    assert.match(codex.reason, TERMINAL);
    const [declined] = judge(world, "omp", { commands: [RAW_RESOLVE], cwd: repo.dir, confirm: false });
    assert.equal(declined.decision, "ask");
    assert.equal(declined.asked.length, 1);
    assert.match(declined.asked[0].text, ROUND_QUESTION);
    assert.equal(declined.proceeded, false);
    const [accepted] = judge(world, "omp", { commands: [RAW_RESOLVE], cwd: repo.dir, confirm: true });
    assert.equal(accepted.decision, "ask");
    assert.equal(accepted.proceeded, true);
    const [headless] = judge(world, "omp", { commands: [RAW_RESOLVE], cwd: repo.dir, hasUI: false });
    assert.equal(headless.decision, "deny");
    assert.equal(headless.asked.length, 0);
    assert.match(headless.reason, OMP_WITHOUT_SCREEN);
    assert.match(headless.reason, TERMINAL);
  });
}

test("Solo autopilot: the always-denied calls stay denied however the option is written", (t) => {
  const { world, repo } = project(t, CARDS[2]);
  assertTerminalDenials(world, repo, WRITTEN_ANOTHER_WAY, "Solo autopilot");
});
