import assert from "node:assert/strict";
import { test } from "node:test";
import { CALLERS, allLocks, judgeFrom, targetWorld } from "./lib/target-world.mjs";

const UPSTREAM = "ctxr-dev/calmer";
const FORMER = `ctxr-dev/${["github", "dev", "methodology"].join("-")}`;
const ASK_ANSWERS = Object.freeze({ claude: "ask", codex: "deny", omp: "deny" });
const NEVER = /setting for it is Never/;
const CREATE = "--head alex:fix/x --title x --body y";

const SPELLINGS = Object.freeze([
  ["www host in a url", `gh pr merge https://www.github.com/${UPSTREAM}/pull/7`],
  ["a subdomain of github.com in a url", `gh pr merge https://x.github.com/${UPSTREAM}/pull/7`],
  ["a user in a url", `gh pr merge https://user@github.com/${UPSTREAM}/pull/7`],
  ["a port in a url", `gh pr merge https://github.com:443/${UPSTREAM}/pull/7`],
  ["a trailing dot in a url", `gh pr merge https://github.com./${UPSTREAM}/pull/7`],
  ["an escaped slash in a url", "gh pr merge https://github.com/ctxr-dev%2Fcalmer/pull/7"],
  ["an escaped letter in a url", "gh pr merge https://github.com/ctxr-dev/%63almer/pull/7"],
  ["a www host in --repo", `gh pr create --repo www.github.com/${UPSTREAM} ${CREATE}`],
  ["a subdomain of github.com in --repo", `gh pr create --repo x.github.com/${UPSTREAM} ${CREATE}`],
  ["a port in GH_HOST", `GH_HOST=github.com:443 gh pr merge 7 -R ${UPSTREAM}`],
  ["a www host in GH_HOST", `GH_HOST=www.github.com gh pr merge 7 -R ${UPSTREAM}`],
  ["the name before the rename in -R", `gh pr merge 7 -R ${FORMER}`],
  ["the name before the rename in a url", `gh pr merge https://github.com/${FORMER}/pull/7`],
  ["the name before the rename on www", `gh pr create --repo www.github.com/${FORMER} ${CREATE}`],
]);

test("a raw write to the upstream asks on Claude and is refused on Codex and OMP, whatever the spelling of its host or its name", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  for (const [name, text] of SPELLINGS) {
    for (const caller of CALLERS) {
      const verdict = await judgeFrom(world, caller, text, world.worktree);
      assert.equal(verdict.d, ASK_ANSWERS[caller.client], `${caller.client}: ${name}`);
    }
  }
});

test("a raw write to the set-up upstream is judged by the layer of the upstream, whatever the spelling of its host or its name", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask"), siblings: { [`github.com/${UPSTREAM}`]: allLocks("never") } });
  for (const [name, text] of SPELLINGS) {
    for (const caller of CALLERS) {
      const verdict = await judgeFrom(world, caller, text, world.worktree);
      assert.equal(verdict.d, "deny", `${caller.client}: ${name}`);
      assert.match(String(verdict.r), NEVER, `${caller.client}: ${name}`);
    }
  }
});

test("a raw write to a host that only ends in the letters of github.com is not a write to the upstream", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("never") });
  for (const text of [`gh pr merge https://github.com.evil.example/${UPSTREAM}/pull/7`, `gh pr create --repo github.com.evil.example/${UPSTREAM} ${CREATE}`]) {
    for (const caller of CALLERS) {
      const verdict = await judgeFrom(world, caller, text, world.worktree);
      assert.ok(!/setting for it is Never/.test(String(verdict.r ?? "")), `${caller.client}: ${text}: ${verdict.r}`);
    }
  }
});
