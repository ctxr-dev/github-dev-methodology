import assert from "node:assert/strict";
import { test } from "node:test";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/change-host.mjs";
import { githubHost } from "../../plugins/calmer/skills/calmer/scripts/providers/github/adapter.mjs";
import { composeWorld, layerOf } from "./lib/compose-world.mjs";

const REPO = { default_branch: "trunk", allow_squash_merge: true, allow_merge_commit: false, allow_rebase_merge: false, allow_auto_merge: true, delete_branch_on_merge: true, private: false, owner: { type: "Organization" } };
const REQUIRE_ONE = [{ type: "pull_request", ruleset_id: 7, parameters: { required_approving_review_count: 1 } }];
const answer = (body) => ({ body });

function fakeTransport(calls, { failing = false } = {}) {
  return {
    rest: async (method, path) => {
      calls.push(`${method} ${path}`);
      if (failing) throw new Error("HTTP 403: forbidden");
      if (path === "repos/acme/widgets") return answer(REPO);
      if (path.startsWith("repos/acme/widgets/rules/branches/")) return answer(REQUIRE_ONE);
      if (path === "repos/acme/widgets/rulesets/7") return answer({ current_user_can_bypass: "never" });
      if (path.startsWith("repos/acme/widgets/labels")) return answer([]);
      throw new Error(`unexpected ${method} ${path}`);
    },
    graphql: async () => answer({ data: { repository: { issueTypes: { nodes: [{ name: "Task" }] } } } }),
  };
}

const hostOver = (transport) => Object.freeze({ ...githubHost, create: (options) => githubHost.create({ ...options, transport }) });
const contextOver = (t, transport, options = {}) => composeWorld(t, { registry: Object.freeze([hostOver(transport)]), ...options }).context();

test("the production context carries the governance reader of the real GitHub provider and reads nothing until it is used", async (t) => {
  const calls = [];
  const ctx = await contextOver(t, fakeTransport(calls));
  assert.equal(typeof ctx.governance.read, "function");
  assert.deepEqual(calls, []);
  const facts = await ctx.governance.read();
  assert.equal(facts.branch, "trunk");
  assert.match(facts.fingerprint, /^[0-9a-f]{64}$/);
  assert.ok(calls.includes("GET repos/acme/widgets/rules/branches/trunk"));
});

test("the doctor check prints its five lines from the production context", async (t) => {
  const lines = await doctorChecks(await contextOver(t, fakeTransport([])));
  assert.deepEqual(lines.map((line) => [line.id, line.level]), [["change-host.merge-methods", "ok"], ["change-host.required", "ok"], ["change-host.bypass", "ok"], ["change-host.queue", "ok"], ["change-host.fingerprint", "ok"]]);
  assert.equal(lines[0].message, "merge methods on: squash; auto-merge on; delete branch on merge on");
  assert.equal(lines[1].message, "trunk needs 1 approval and no check");
  assert.equal(lines[2].message, "your account cannot bypass the rules of trunk");
  assert.match(lines[4].message, /^governance fingerprint [0-9a-f]{12}$/);
});

test("an unreadable rule source is the one failing line from the production context", async (t) => {
  const lines = await doctorChecks(await contextOver(t, fakeTransport([], { failing: true })));
  assert.deepEqual(lines.map((line) => [line.id, line.level]), [["change-host.governance", "fail"]]);
  assert.match(lines[0].message, /could not be read: HTTP 403: forbidden; the stored fingerprint was not changed$/);
});

test("a repository with no host has no governance reader, so the check prints nothing and nothing is read", async (t) => {
  const calls = [];
  const ctx = await contextOver(t, fakeTransport(calls), { layer: layerOf({ profile: "branches-only" }) });
  assert.equal(ctx.governance, null);
  assert.deepEqual(await doctorChecks(ctx), []);
  assert.deepEqual(calls, []);
});

test("a context with no recorded git refuses the governance reader the way it refuses the change host", async (t) => {
  const unrecorded = await composeWorld(t, { record: false }).context();
  assert.throws(() => unrecorded.governance, /there is no readable record of git: run calmer doctor/);
});
