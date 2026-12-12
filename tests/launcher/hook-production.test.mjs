import assert from "node:assert/strict";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { IDENTITY, homeWithMerge } from "./lib/scoped-home.mjs";
import { masker } from "./lib/secret-env.mjs";

const DAY = 86_400_000;
const MERGE = "gh pr merge 5 --squash --match-head-commit abc1234def5678";
const agoDays = (days) => new Date(Date.now() - days * DAY).toISOString();
const isLoginRead = (args) => args.includes("--jq");

const pullBody = (change = {}) => ({
  data: {
    viewer: { login: "octo" },
    repository: {
      defaultBranchRef: { name: "main" },
      issueOrPullRequest: {
        __typename: "PullRequest",
        headRefName: "dependabot/npm/x",
        headRefOid: "abc1234def5678",
        title: "Bump x from 1.2.3 to 1.2.4",
        headRepository: { nameWithOwner: "o/r" },
        baseRepository: { nameWithOwner: "o/r" },
        author: { __typename: "Bot", login: "dependabot" },
        commits: { nodes: [{ commit: { message: "Bump x\n\nupdate-type: version-update:semver-patch", committedDate: agoDays(20), pushedDate: agoDays(20), checkSuites: { nodes: [{ createdAt: agoDays(20), push: { nextSha: "abc1234def5678" } }] }, statusCheckRollup: { contexts: { nodes: [{ __typename: "CheckRun", name: "build", conclusion: "SUCCESS", isRequired: true }] } } } }] },
        timelineItems: { nodes: [] },
        reviews: { nodes: [] },
        ...change,
      },
    },
  },
});

function fakeGh({ body, login = { status: 0, stdout: "octo\n" } }) {
  const calls = [];
  const run = (tool, args, options = {}) => {
    if (tool !== "gh") return { status: 128, stdout: "", stderr: "fatal: not a git repository", error: null };
    calls.push({ tool, args, input: options.input });
    if (isLoginRead(args)) return { stderr: "", error: null, ...login };
    return { status: 0, stdout: `HTTP/2.0 200 OK\r\nx-github-request-id: R1\r\n\r\n${JSON.stringify(body)}`, stderr: "", error: null };
  };
  return { calls, run };
}

async function judgeMerge(t, gh) {
  const home = await homeWithMerge(tmpDir(t, "hook-production-"), "scoped");
  const ports = { account: home, home, identity: IDENTITY, exec: gh, masker, now: Date.now, script: "/p/scripts/calmer.mjs" };
  return runHook({ client: "claude", event: "PreToolUse", payload: { tool_name: "Bash", tool_input: { command: MERGE }, cwd: home }, env: {}, ports });
}

test("the production registry and transport read the scope of a scoped merge through gh, and allow a dependabot patch that holds it", async (t) => {
  const gh = fakeGh({ body: pullBody() });
  const answer = await judgeMerge(t, gh);
  assert.equal(answer.d, "allow");
  assert.equal(gh.calls.length, 2);
  assert.deepEqual(gh.calls[0].args, ["api", "user", "--jq", ".login"]);
  assert.deepEqual(gh.calls[1].args, ["api", "graphql", "-i", "--input", "-"]);
  const sent = JSON.parse(gh.calls[1].input);
  assert.deepEqual(sent.variables, { owner: "o", name: "r", number: 5 });
  assert.match(sent.query, /ChangeHostScope/);
});

test("the same wiring asks when the pull request does not hold the scope, or when gh has no login or no answer", async (t) => {
  const stranger = fakeGh({ body: pullBody({ author: { __typename: "User", login: "alice" } }) });
  assert.equal((await judgeMerge(t, stranger)).d, "ask");
  const signedOut = fakeGh({ body: pullBody(), login: { status: 1, stdout: "" } });
  assert.equal((await judgeMerge(t, signedOut)).d, "ask");
  const silent = fakeGh({ body: { errors: [{ message: "Could not resolve to a PullRequest" }] } });
  assert.equal((await judgeMerge(t, silent)).d, "ask");
});
