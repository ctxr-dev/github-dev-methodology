import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { githubHost } from "../../plugins/calmer/skills/calmer/scripts/providers/github/adapter.mjs";
import { composeWorld } from "./lib/compose-world.mjs";
import "./lib/scoped-account.preload.mjs";

const NODE_ID = "R_kgDOAbCdEf";
const REPO = { node_id: NODE_ID, default_branch: "trunk", allow_squash_merge: true, allow_merge_commit: false, allow_rebase_merge: false, allow_auto_merge: true, delete_branch_on_merge: true, private: false, owner: { type: "Organization" } };
const answer = (body) => ({ body });
const STORED = /Calmer stored the fingerprint of the rules it read \(([0-9a-f]{12})\)\. It will ask you when they change\./;
const SAME = /governance fingerprint [0-9a-f]{12}, the same as the one Calmer stored/;

function rulesOf(state) {
  return [
    { type: "pull_request", ruleset_id: 7, parameters: { required_approving_review_count: 1 } },
    { type: "required_status_checks", ruleset_id: 7, parameters: { required_status_checks: state.checks.map((context) => ({ context })) } },
  ];
}

function transportOver(state) {
  return {
    rest: async (method, path) => {
      if (state.failing) throw new Error("HTTP 403: forbidden");
      if (path === "repos/acme/widgets") return answer(REPO);
      if (path.startsWith("repos/acme/widgets/rules/branches/")) return answer(rulesOf(state));
      if (path === "repos/acme/widgets/rulesets/7") return answer({ current_user_can_bypass: "never" });
      if (path.startsWith("repos/acme/widgets/labels")) return answer([]);
      throw new Error(`unexpected ${method} ${path}`);
    },
    graphql: async () => answer({ data: { repository: { issueTypes: { nodes: [{ name: "Task" }] } } } }),
  };
}

function setUp(t) {
  const state = { checks: ["build"], failing: false };
  const transport = transportOver(state);
  const registry = Object.freeze([Object.freeze({ ...githubHost, create: (options) => githubHost.create({ ...options, transport }) })]);
  const world = composeWorld(t, { registry });
  process.env.CALMER_TEST_ACCOUNT = world.account;
  const file = join(world.home, "repos", "github.com", "acme", "widgets", "fingerprint.json");
  const doctor = (...flags) => world.inProcess(["doctor", "--all", ...flags]);
  return { state, doctor, file };
}

test("a real doctor run goes baseline, same, changed, accept, same on a temp home", async (t) => {
  const { state, file, doctor } = setUp(t);
  assert.equal(existsSync(file), false);
  const first = await doctor();
  assert.match(first.out, STORED);
  const baseline = readFileSync(file);
  assert.equal(JSON.parse(baseline).nodeId, NODE_ID);
  assert.deepEqual(JSON.parse(baseline).watched.requiredChecks, ["build"]);

  assert.match((await doctor()).out, SAME);
  assert.equal(readFileSync(file).equals(baseline), true);

  state.checks = ["build", "lint"];
  const changed = await doctor();
  assert.match(changed.out, /changed since Calmer last read them/);
  assert.match(changed.out, /lint/);
  assert.match(changed.out, /calmer doctor --accept-rules/);
  assert.equal(readFileSync(file).equals(baseline), true);
  assert.match((await doctor()).out, /changed since Calmer last read them/);
  assert.equal(readFileSync(file).equals(baseline), true);

  const accepted = await doctor("--accept-rules");
  assert.match(accepted.out, /Calmer read the rules again and stored the new fingerprint \(([0-9a-f]{12})\)\./);
  assert.equal(readFileSync(file).equals(baseline), false);
  const record = JSON.parse(readFileSync(file));
  assert.deepEqual(record.watched.requiredChecks, ["build", "lint"]);
  assert.equal(record.nodeId, NODE_ID);

  const settled = readFileSync(file);
  assert.match((await doctor()).out, SAME);
  assert.equal(readFileSync(file).equals(settled), true);
});

test("a real doctor run refuses to accept rules it cannot read and keeps the stored fingerprint", async (t) => {
  const { state, file, doctor } = setUp(t);
  await doctor();
  const baseline = readFileSync(file);
  state.checks = ["build", "lint"];
  state.failing = true;
  const refused = await doctor("--accept-rules");
  assert.equal(refused.exit, 1);
  assert.match(refused.out + refused.err, /--accept-rules did nothing and the stored fingerprint was not changed/);
  assert.equal(readFileSync(file).equals(baseline), true);
  state.failing = false;
  assert.match((await doctor()).out, /changed since Calmer last read them/);
  assert.equal(readFileSync(file).equals(baseline), true);
});
