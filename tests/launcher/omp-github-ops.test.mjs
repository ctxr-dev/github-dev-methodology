import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { payloadOf as ompPayloadOf } from "../../plugins/calmer/omp/calls.js";
import { githubCommand } from "../../plugins/calmer/omp/commands.js";
import { SESSION_A, WORLD_IDENTITY, allLocks, hookWorld, judgePayload } from "./lib/hook-world.mjs";

const OPS = JSON.parse(readFileSync(new URL("../fixtures/launcher/omp/github-ops.json", import.meta.url), "utf8"));
const UNREADABLE = "$(unreadable github call)";

const ompContext = (world) => ({ cwd: world.worktree, hasUI: true, sessionManager: { getSessionId: () => SESSION_A.id } });
const ompJudge = (world, toolName, input) => judgePayload(world, "omp", ompPayloadOf({ toolName, toolCallId: "call-1", input }, ompContext(world)), {});

const updates = (repo) => [
  [{ op: "pr_update", pr: "7", state: "closed" }, "gh pr close '7'"],
  [{ op: "pr_update", pr: "7", state: "open", repo }, `gh pr reopen '7' --repo '${repo}'`],
  [{ op: "pr_update", pr: "7", draft: true }, "gh pr ready '7' --undo"],
  [{ op: "pr_update", pr: "7", draft: false, repo }, `gh pr ready '7' --repo '${repo}'`],
  [{ op: "pr_update", pr: "7", base: "main" }, "gh pr edit '7' --base 'main'"],
  [{ op: "pr_update", pr: "7", title: "A b", label: ["x"], reviewer: ["a"], assignee: ["c"], body: "t" }, "gh pr edit '7' --title 'A b' --body 't' --add-reviewer 'a' --add-assignee 'c' --add-label 'x'"],
  [{ op: "pr_update", pr: "7", state: "closed", draft: true, base: "main", repo }, `gh pr edit '7' --base 'main' --repo '${repo}'\ngh pr ready '7' --undo --repo '${repo}'\ngh pr close '7' --repo '${repo}'`],
  [{ op: "pr_update", pr: "7", state: "open", title: "T" }, "gh pr reopen '7'\ngh pr edit '7' --title 'T'"],
  [{ op: "pr_update", pr: "#7" }, "gh pr edit '#7'"],
];
const WORLD_SLUG = `${WORLD_IDENTITY.owner}/${WORLD_IDENTITY.repo}`;

test("every op of the OMP github tool is a read that is passed or a write that names a command", () => {
  for (const op of OPS.read) assert.equal(githubCommand({ op }), null, op);
  for (const op of OPS.write) {
    const command = githubCommand({ op, pr: "7", repo: "o/r" });
    assert.equal(typeof command, "string", op);
    assert.ok(command.startsWith("gh ") || command.startsWith("git "), `${op}: ${command}`);
    assert.ok(!command.includes(UNREADABLE), op);
  }
});

test("pr_update names the gh verb of each change that it makes, in the order OMP runs them", () => {
  for (const [input, command] of updates("o/r")) assert.equal(githubCommand(input), command, JSON.stringify(input));
});

test("an op that is not in the table is judged after its own verb and as an unreadable call", () => {
  for (const op of ["pr_merge", "pr_foo", "search_future", "issue_close"]) {
    const command = githubCommand({ op, repo: "o/r" });
    assert.ok(command.endsWith(`\n${UNREADABLE}`), `${op}: ${command}`);
  }
  assert.equal(githubCommand({ op: "pr_update", pr: "7", state: "merged" }), UNREADABLE);
  assert.equal(githubCommand({ op: "constructor" }).endsWith(UNREADABLE), true);
});

test("through the hook, each pr_update change is answered as the gh verb that it runs, with every lock never", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  for (const [input, command] of updates(WORLD_SLUG)) {
    const answer = await ompJudge(world, "github", input);
    assert.notEqual(answer.d, "allow", `${JSON.stringify(input)}: ${JSON.stringify(answer)}`);
    assert.deepEqual(answer, await ompJudge(world, "bash", { command }), JSON.stringify(input));
  }
  for (const input of [{ op: "pr_merge", pr: "7" }, { op: "pr_foo" }, { op: "search_future", query: "x" }, { op: "pr_update", pr: "7", state: "merged" }]) {
    assert.notEqual((await ompJudge(world, "github", input)).d, "allow", JSON.stringify(input));
  }
});

test("through the hook, the reads of the github tool are allowed with every lock never", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  for (const op of OPS.read) assert.deepEqual(await ompJudge(world, "github", { op, repo: "o/r", query: "x" }), { d: "allow" }, op);
});
