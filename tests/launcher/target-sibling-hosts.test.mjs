import assert from "node:assert/strict";
import { test } from "node:test";
import { CALLERS, allLocks, judgeFrom, targetWorld } from "./lib/target-world.mjs";

const NEVER = /setting for it is Never/;
const CREATE = "--head alex:fix/x --title x --body y";
const GITHUB_SIBLING = "github.com/acme/gadgets";
const TENANCY_SIBLING = "acme.ghe.com/acme/gadgets";

const GITHUB_CALLS = Object.freeze([
  ["a www host in a url", "gh pr merge https://www.github.com/acme/gadgets/pull/7"],
  ["a subdomain of github.com in a url", "gh pr merge https://x.github.com/acme/gadgets/pull/7"],
  ["a user and a port in a url", "gh pr merge https://user@github.com:443/acme/gadgets/pull/7"],
  ["a trailing dot in a url", "gh pr merge https://github.com./acme/gadgets/pull/7"],
  ["a www host in --repo", `gh pr create --repo www.github.com/acme/gadgets ${CREATE}`],
  ["upper case in --repo", `gh pr create --repo GitHub.com/ACME/Gadgets ${CREATE}`],
]);

const TENANCY_CALLS = Object.freeze([
  ["a port in GH_HOST", "GH_HOST=acme.ghe.com:443 gh pr merge 7 -R acme/gadgets"],
  ["an api host in GH_HOST", "GH_HOST=api.acme.ghe.com gh pr merge 7 -R acme/gadgets"],
  ["an api host with a port in GH_HOST", "GH_HOST=api.acme.ghe.com:443 gh pr merge 7 -R acme/gadgets"],
  ["an api host with a port in --hostname", "gh api --hostname api.acme.ghe.com:443 -X PUT repos/acme/gadgets/pulls/7/merge"],
]);

async function assertNever(world, calls) {
  for (const [name, call] of calls) {
    for (const caller of CALLERS) {
      const verdict = await judgeFrom(world, caller, call, world.worktree);
      assert.equal(verdict.d, "deny", `${caller.client}: ${name}`);
      assert.match(verdict.r, NEVER, `${caller.client}: ${name}`);
    }
  }
}

test("a raw write to a repository on github.com is judged by the layer of that repository, whatever the spelling of its host", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask"), siblings: { [GITHUB_SIBLING]: allLocks("never") } });
  await assertNever(world, GITHUB_CALLS);
});

test("a raw write on an enterprise tenancy host is judged by the layer of the repository on the tenancy, whatever the spelling of the host", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask"), siblings: { [TENANCY_SIBLING]: allLocks("never") } });
  await assertNever(world, TENANCY_CALLS);
});
