import assert from "node:assert/strict";
import { test } from "node:test";
import { generatedMatrix } from "../../e2e/scenarios/lib/matrix-rows.mjs";
import { mapCall } from "../../e2e/scenarios/lib/matrix-world.mjs";
import { CALLERS, allLocks, judgeFrom, targetWorld } from "../launcher/lib/target-world.mjs";

const ACCOUNT = "/account";
const WORLD_REPO = "acme/widgets";
const NEVER = /setting for it is Never/;
const FLAG_CALLS = Object.freeze(["gh -R o/r pr merge 5", "gh -Ra/b pr merge 5"]);
const MATRIX_CLIENT = Object.freeze({ claude: "claude", codex: "codex", omp: "omp-no-screen" });
const STATE = Object.freeze({ ids: {}, world: { product: { calmer: "/product/calmer.mjs" }, account: ACCOUNT }, tree: "/tree", repo: { dir: "/repo" }, other: { dir: "/other" }, node: "/node", gh: "/gh", gitConfig: "/gitconfig" });

const mapped = (call) => mapCall(STATE, call, "repo");

test("a -R flag that names the repository of the oracle names the repository of the world, separate or attached, before the verb or after it", () => {
  assert.equal(mapped("gh -R o/r pr merge 5"), `gh -R ${WORLD_REPO} pr merge 5`);
  assert.equal(mapped("gh -Ra/b pr merge 5"), `gh -R${WORLD_REPO} pr merge 5`);
  assert.equal(mapped("gh pr merge 5 -R o/r"), `gh pr merge 5 -R ${WORLD_REPO}`);
  assert.equal(mapped("gh pr merge 5 -Ra/b"), `gh pr merge 5 -R${WORLD_REPO}`);
});

test("the REST endpoint of the repository of the oracle names the repository of the world", () => {
  assert.equal(mapped("gh api -X POST repos/o/r/merges -f head=x"), `gh api -X POST repos/${WORLD_REPO}/merges -f head=x`);
});

test("a name that is not the -R flag of the oracle repository stays as written: an extension, a marketplace, another repository and a path", () => {
  for (const call of ["gh extension install a/b", "claude plugin marketplace add a/b", "gh pr merge 5 -R acme/other", "gh pr merge 5 -R o/rx", "gh pr merge 5 -R xo/r"]) assert.equal(mapped(call), call);
  assert.equal(mapped("cp /x/c.json /h/.calmer/repos/github.com/o/r/config.json"), `cp /x/c.json ${ACCOUNT}/.calmer/repos/github.com/o/r/config.json`);
});

test("the -R calls of C143 get the decision of the oracle in a world whose set-up repository is the one that the mapped call names", async (t) => {
  const rows = generatedMatrix().rows.filter(({ id, call }) => id.startsWith("C143 | ") && FLAG_CALLS.includes(call));
  for (const authority of ["never", "ask"]) {
    const world = await targetWorld(t, { permissions: allLocks(authority) });
    for (const caller of CALLERS) {
      const wanted = rows.filter((row) => row.client === MATRIX_CLIENT[caller.client] && row.world.permissions.merge === authority);
      assert.deepEqual(wanted.map(({ call }) => call), FLAG_CALLS, `${caller.client} runs both calls under ${authority}`);
      for (const row of wanted) {
        const verdict = await judgeFrom(world, caller, mapped(row.call), world.worktree);
        assert.equal(verdict.d, row.expect.decision, `${caller.client} under ${authority}: ${row.call}`);
        if (authority === "never") assert.match(verdict.r, NEVER, `${caller.client}: ${row.call}`);
      }
    }
  }
});
