import assert from "node:assert/strict";
import { test } from "node:test";
import { CALLERS, allLocks, judgeFrom, targetWorld } from "./lib/target-world.mjs";

const NEVER = /setting for it is Never/;
const UNREAD_OR_NEVER = /setting for it is Never|could not read part of this text before it is sent/;
const ENTERPRISE = "ghe.example.com";
const MERGE_PATH = "repos/acme/widgets/pulls/5/merge";
const ENTERPRISE_REPO = `${ENTERPRISE}/acme/widgets`;

const ENTERPRISE_CALLS = [
  ["the REST URL of the enterprise host", `gh api -X PUT https://${ENTERPRISE}/api/v3/${MERGE_PATH}`],
  ["--hostname before the endpoint", `gh api --hostname ${ENTERPRISE} -X PUT ${MERGE_PATH}`],
  ["--hostname after the endpoint, with an equals sign", `gh api -X PUT ${MERGE_PATH} --hostname=${ENTERPRISE}`],
  ["GH_HOST before the call", `GH_HOST=${ENTERPRISE} gh api -X PUT ${MERGE_PATH}`],
  ["GH_HOST given through env", `env GH_HOST=${ENTERPRISE} gh api -X PUT ${MERGE_PATH}`],
  ["a REST URL against another GH_HOST", `GH_HOST=github.com gh api -X PUT https://${ENTERPRISE}/api/v3/${MERGE_PATH}`],
  ["a REST URL against another --hostname", `gh api --hostname github.com -X PUT https://${ENTERPRISE}/api/v3/${MERGE_PATH}`],
  ["--hostname against another GH_HOST", `GH_HOST=github.com gh api --hostname ${ENTERPRISE} -X PUT ${MERGE_PATH}`],
  ["GH_HOST for the -R name that has no host", `GH_HOST=${ENTERPRISE} gh -R acme/widgets pr merge 5`],
  ["GH_HOST for the GH_REPO name that has no host", `GH_HOST=${ENTERPRISE} GH_REPO=acme/widgets gh pr merge 5`],
  ["the host that -R writes", `gh -R ${ENTERPRISE_REPO} pr merge 5`],
  ["the host that -R writes against another GH_HOST", `GH_HOST=github.com gh -R ${ENTERPRISE_REPO} pr merge 5`],
];

const GITHUB_CALLS = [
  ["the REST URL of github.com", `gh api -X PUT https://api.github.com/${MERGE_PATH}`],
  ["an endpoint with no host", `gh api -X PUT ${MERGE_PATH}`],
  ["--hostname github.com", `gh api --hostname github.com -X PUT ${MERGE_PATH}`],
  ["GH_HOST github.com", `GH_HOST=github.com gh api -X PUT ${MERGE_PATH}`],
  ["a -R name that has no host", "gh -R acme/widgets pr merge 5"],
];

const UNREADABLE_HOSTS = [
  ["a --hostname that a variable fills", `gh api --hostname "$HOST" -X PUT ${MERGE_PATH}`, NEVER],
  ["a GH_HOST that a variable fills", `GH_HOST="$HOST" gh api -X PUT ${MERGE_PATH}`, UNREAD_OR_NEVER],
  ["a GH_HOST that a variable fills for a -R name", `GH_HOST="$HOST" gh -R acme/widgets pr merge 5`, UNREAD_OR_NEVER],
];

async function assertAll(world, calls, expectation) {
  for (const [name, call, expected] of calls) {
    for (const caller of CALLERS) {
      const verdict = await judgeFrom(world, caller, call, world.worktree);
      assert.equal(verdict.d, "deny", `${caller.client}: ${name}`);
      expectation(verdict, `${caller.client}: ${name}`, expected);
    }
  }
}

test("a gh call on an enterprise host is judged by the layer of the repository on that host, whatever the session repository says", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask"), siblings: { [ENTERPRISE_REPO]: allLocks("never") } });
  await assertAll(world, ENTERPRISE_CALLS, (verdict, label) => assert.match(verdict.r, NEVER, label));
});

test("a gh call on github.com is judged by the layer of the repository on github.com, though the same name is set up on an enterprise host", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("never"), siblings: { [ENTERPRISE_REPO]: allLocks("ask") } });
  await assertAll(world, GITHUB_CALLS, (verdict, label) => assert.match(verdict.r, NEVER, label));
});

test("a host that cannot be read names a target that cannot be read, so the stricter of the folder and the defaults judges the call", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("never"), siblings: { [ENTERPRISE_REPO]: allLocks("ask") } });
  await assertAll(world, UNREADABLE_HOSTS, (verdict, label, expected) => assert.match(verdict.r, expected, label));
});
