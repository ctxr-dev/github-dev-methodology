import assert from "node:assert/strict";
import { test } from "node:test";
import { CALLERS, allLocks, judgeFrom, targetWorld } from "./lib/target-world.mjs";

const UPSTREAM = "ctxr-dev/calmer";
const NEVER = /setting for it is Never/;
const TERMINAL = /yourself in a terminal\.$/;
const ASK_ANSWERS = Object.freeze({ claude: "ask", codex: "deny", omp: "deny" });

const RAW_PULL_REQUESTS = Object.freeze([
  ["--repo and an owner:branch head", `gh pr create --repo ${UPSTREAM} --head alex:fix/x --title x --body y`],
  ["-R", `gh pr create -R ${UPSTREAM} --head alex:fix/x --title x --body y`],
  ["-R written without a space", `gh pr create -R${UPSTREAM} --head alex:fix/x --title x --body y`],
  ["--repo=", `gh pr create --repo=${UPSTREAM} --head alex:fix/x --title x --body y`],
  ["a head with no owner", `gh pr create --repo ${UPSTREAM} --head fix/x --title x --body y`],
  ["no head", `gh pr create --repo ${UPSTREAM} --title x --body y`],
  ["a host prefix", `gh pr create --repo github.com/${UPSTREAM} --head alex:fix/x --title x --body y`],
  ["capitals", `gh pr create --repo CTXR-dev/Calmer --head alex:fix/x --title x --body y`],
  ["GH_REPO", `GH_REPO=${UPSTREAM} gh pr create --head alex:fix/x --title x --body y`],
  ["env GH_REPO", `env GH_REPO=${UPSTREAM} gh pr create --head alex:fix/x --title x --body y`],
  ["--repo before the verb", `gh --repo ${UPSTREAM} pr create --head alex:fix/x --title x --body y`],
]);

const OTHER_RAW_WRITES = Object.freeze([
  ["a comment", `gh pr comment 7 -R ${UPSTREAM} --body x`],
  ["a review", `gh pr review 7 -R ${UPSTREAM} --comment --body x`],
  ["a close", `gh pr close 7 -R ${UPSTREAM}`],
  ["a merge", `gh pr merge 7 -R ${UPSTREAM}`],
  ["a merge by URL", `gh pr merge https://github.com/${UPSTREAM}/pull/7`],
  ["auto-merge", `gh pr merge 7 --auto -R ${UPSTREAM}`],
]);

const READS = Object.freeze([
  `gh pr view 7 -R ${UPSTREAM}`,
  `gh pr list -R ${UPSTREAM}`,
  `gh pr diff 7 -R ${UPSTREAM}`,
  `gh pr checks 7 -R ${UPSTREAM}`,
  `gh repo view ${UPSTREAM}`,
  `gh issue list -R ${UPSTREAM}`,
  `gh api repos/${UPSTREAM}/pulls`,
]);

const NOT_THE_UPSTREAM = Object.freeze([
  ["another owner", "gh pr create --repo someone/else --head alex:fix/x --title x --body y"],
  ["a longer repository name", `gh pr create --repo ${UPSTREAM}-tools --head alex:fix/x --title x --body y`],
  ["the same name under another owner", "gh pr create --repo someone/calmer --head alex:fix/x --title x --body y"],
  ["the same name on an enterprise host", `gh pr create --repo ghe.example.com/${UPSTREAM} --head alex:fix/x --title x --body y`],
]);

const FOLDERS = Object.freeze(["worktree", "other", "plain"]);

async function assertAsked(world, forms, folders = FOLDERS) {
  for (const folder of folders) {
    for (const [name, text] of forms) {
      for (const caller of CALLERS) {
        const verdict = await judgeFrom(world, caller, text, world[folder]);
        assert.equal(verdict.d, ASK_ANSWERS[caller.client], `${caller.client}: ${name} from ${folder}`);
        if (caller.client !== "claude") assert.match(verdict.r, TERMINAL, `${caller.client}: ${name} from ${folder}`);
      }
    }
  }
}

test("a raw pull request to the upstream asks on Claude and is refused on Codex and OMP, from every folder, whatever form names the upstream", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  await assertAsked(world, RAW_PULL_REQUESTS);
});

test("a raw pull request to the upstream asks when the session folder is Narrow cases", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("scoped") });
  await assertAsked(world, RAW_PULL_REQUESTS);
});

test("every other raw pull request write to the upstream asks too", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  await assertAsked(world, OTHER_RAW_WRITES);
});

test("a raw pull request to the upstream is never judged looser than the session folder", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("never") });
  for (const [name, text] of RAW_PULL_REQUESTS) {
    for (const caller of CALLERS) {
      const verdict = await judgeFrom(world, caller, text, world.worktree);
      assert.equal(verdict.d, "deny", `${caller.client}: ${name}`);
      assert.match(verdict.r, NEVER, `${caller.client}: ${name}`);
    }
  }
});

test("a raw pull request to the upstream meets a global Never", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask"), globals: { pr: "never" } });
  for (const folder of FOLDERS) {
    for (const caller of CALLERS) {
      const verdict = await judgeFrom(world, caller, RAW_PULL_REQUESTS[0][1], world[folder]);
      assert.equal(verdict.d, "deny", `${caller.client} from ${folder}`);
      assert.match(verdict.r, NEVER, `${caller.client} from ${folder}`);
    }
  }
});

test("a read of the upstream is allowed", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  for (const folder of FOLDERS) {
    for (const text of READS) {
      for (const caller of CALLERS) assert.equal((await judgeFrom(world, caller, text, world[folder])).d, "allow", `${caller.client}: ${text} from ${folder}`);
    }
  }
});

test("a pull request to a repository that is not the upstream is judged by the global locks alone", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  for (const folder of FOLDERS) {
    for (const [name, text] of NOT_THE_UPSTREAM) {
      for (const caller of CALLERS) assert.equal((await judgeFrom(world, caller, text, world[folder])).d, "allow", `${caller.client}: ${name} from ${folder}`);
    }
  }
});

test("a set-up upstream is judged by its own layer, not by the session folder", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("never"), siblings: { [`github.com/${UPSTREAM}`]: allLocks("scoped") } });
  for (const caller of CALLERS) {
    const verdict = await judgeFrom(world, caller, RAW_PULL_REQUESTS[0][1], world.worktree);
    assert.equal(verdict.d, ASK_ANSWERS[caller.client], caller.client);
    assert.doesNotMatch(verdict.r, NEVER, caller.client);
  }
});
