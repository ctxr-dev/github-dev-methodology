import assert from "node:assert/strict";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/pr-round.mjs";
import { createChangeHost } from "../../plugins/calmer/skills/calmer/scripts/providers/github/change-host.mjs";
import { IDENTITY, stubTransport } from "../change-host/transport-stub.mjs";
import { PULL, roundWorld } from "./lib/round-world.mjs";

const FAILED_RUN = {
  __typename: "CheckRun", name: "lint", status: "COMPLETED", conclusion: "FAILURE", summary: "The runner lost communication with the server", isRequired: true,
  checkSuite: { workflowRun: { databaseId: 101, runAttempt: 1 } },
};

function realHostWorld(t) {
  const world = roundWorld(t);
  const transport = stubTransport({
    graphql: [
      [/statusCheckRollup/, { repository: { pullRequest: { commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { pageInfo: { hasNextPage: false }, nodes: [FAILED_RUN] } } } }] } } } }],
      [/addPullRequestReviewThreadReply/, { addPullRequestReviewThreadReply: { comment: { id: "C1", url: "https://github.com/o/r/pull/7#c1" } } }],
      [/resolveReviewThread/, (query, variables) => ({ resolveReviewThread: { thread: { id: variables.input.threadId, isResolved: true } } })],
      [/requestReviewsByLogin/, { requestReviewsByLogin: { clientMutationId: null } }],
    ],
    rest: [[/^POST repos\/o\/r\/actions\/runs\/101\/rerun-failed-jobs$/, {}]],
  });
  const real = createChangeHost({ transport, identity: { ...IDENTITY, owner: "o", repo: "r" } });
  const changeHost = { ...real, snapshot: async () => world.snapshot };
  return { world, transport, ctx: { ...world.ctx, changeHost } };
}

const replies = (world) => world.repliesFile([
  { thread: "T1", kind: "fixed", line: "Moved the null check before the loop, see {file src/b.mjs:1} and {commit " + world.first + "} and {pr 12}" },
  { thread: "T2", kind: "not_changed", line: "The current order is needed because the cache is filled first" },
  { thread: "B1", kind: "fixed", line: "Done" },
]);

test("a round runs against the real github change host: preview, then apply, every call in the host's own shape", async (t) => {
  const { world, transport, ctx } = realHostWorld(t);
  const shown = await run([String(PULL), "--replies", replies(world)], ctx);
  assert.equal(shown.exit, 0, shown.lines.join("\n"));
  assert.deepEqual(shown.data.steps, ["reply T1", "reply T2", "reply B1", "resolve B1", "re-request dana", "re-run 101"]);
  assert.match(shown.lines.join("\n"), /\(https:\/\/github\.com\/o\/r\/pull\/12\)/);
  const sent = await run([String(PULL), "--apply", shown.data.previewId], ctx);
  assert.equal(sent.exit, 0, sent.lines.join("\n"));
  assert.equal(sent.data.sent, 6);
  const inputs = transport.calls.filter((call) => call.kind === "graphql").map((call) => call.args[1]?.input);
  assert.deepEqual(inputs.filter((input) => input?.pullRequestReviewThreadId).map((input) => input.pullRequestReviewThreadId), ["T1", "T2", "B1"]);
  assert.deepEqual(inputs.filter((input) => input?.threadId), [{ threadId: "B1" }]);
  assert.deepEqual(transport.calls.filter((call) => call.kind === "rest").map((call) => call.subject), ["POST repos/o/r/actions/runs/101/rerun-failed-jobs"]);
});
