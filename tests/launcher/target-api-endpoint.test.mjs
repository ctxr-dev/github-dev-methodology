import assert from "node:assert/strict";
import { test } from "node:test";
import { CALLERS, allLocks, judgeFrom, targetWorld } from "./lib/target-world.mjs";

const NEVER = /setting for it is Never/;
const MERGE_RULE = /^lock-merge:/;
const ASK_ANSWERS = Object.freeze({ claude: "ask", codex: "deny", omp: "deny" });
const MERGE_MUTATION = "-f query='mutation { mergePullRequest(input: {}) { clientMutationId } }'";

const GRAPHQL_ENDPOINTS = [
  ["the GraphQL URL of an enterprise host", "https://ghe.example.com/api/graphql"],
  ["the GraphQL URL of an enterprise host with a port", "https://ghe.example.com:8443/api/graphql"],
  ["the GraphQL URL of another enterprise host", "https://git.corp.example/api/graphql"],
  ["the GraphQL URL of github.com", "https://api.github.com/graphql"],
  ["the GraphQL name", "graphql"],
];

const REST_MERGES = [
  ["an enterprise REST URL", "gh api -X PUT https://ghe.example.com/api/v3/repos/acme/widgets/pulls/5/merge"],
  ["a github.com REST URL", "gh api -X PUT https://api.github.com/repos/acme/widgets/pulls/5/merge"],
  ["a relative REST path", "gh api -X PUT repos/acme/widgets/pulls/5/merge"],
];

test("the GraphQL endpoint of an enterprise host names no repository, so a merge through it is judged by the locks of the session folder", async (t) => {
  const never = await targetWorld(t, { permissions: allLocks("never") });
  const ask = await targetWorld(t, { permissions: allLocks("ask") });
  for (const [name, endpoint] of GRAPHQL_ENDPOINTS) {
    const call = `gh api ${endpoint} ${MERGE_MUTATION}`;
    for (const caller of CALLERS) {
      const denied = await judgeFrom(never, caller, call, never.worktree);
      assert.equal(denied.d, "deny", `${caller.client}: ${name} under Never`);
      assert.match(denied.r, NEVER, `${caller.client}: ${name} under Never`);
      const asked = await judgeFrom(ask, caller, call, ask.worktree);
      assert.equal(asked.d, ASK_ANSWERS[caller.client], `${caller.client}: ${name} under Ask`);
      assert.match(asked.r, MERGE_RULE, `${caller.client}: ${name} under Ask`);
    }
  }
});

test("the REST path of an endpoint still names its repository, from a folder with no repository", async (t) => {
  const world = await targetWorld(t);
  for (const [name, call] of REST_MERGES) {
    for (const caller of CALLERS) {
      const verdict = await judgeFrom(world, caller, call, world.plain);
      assert.equal(verdict.d, "deny", `${caller.client}: ${name}`);
      assert.match(verdict.r, NEVER, `${caller.client}: ${name}`);
    }
  }
});

test("a GraphQL merge through an enterprise endpoint from a folder with no repository is judged by the global locks", async (t) => {
  const world = await targetWorld(t, { globals: { merge: "never" } });
  const call = `gh api https://ghe.example.com/api/graphql ${MERGE_MUTATION}`;
  for (const cwd of [world.plain, world.other]) {
    for (const caller of CALLERS) {
      const verdict = await judgeFrom(world, caller, call, cwd);
      assert.equal(verdict.d, "deny", `${caller.client} from ${cwd}`);
      assert.match(verdict.r, NEVER, `${caller.client} from ${cwd}`);
    }
  }
});
