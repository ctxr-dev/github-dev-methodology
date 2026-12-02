import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { githubHost } from "../../plugins/calmer/skills/calmer/scripts/providers/github/adapter.mjs";
import { composeWorld, gitIn } from "./lib/compose-world.mjs";
import "./lib/scoped-account.preload.mjs";

const NODE_ID = "R_kgDOAbCdEf";
const REPO = { default_branch: "trunk", allow_squash_merge: true, allow_merge_commit: false, allow_rebase_merge: false, allow_auto_merge: true, delete_branch_on_merge: true, private: false, owner: { type: "Organization" } };
const answer = (body) => ({ body });
const STORED = /Calmer stored the fingerprint of the rules it read \(([0-9a-f]{12})\)\. It will ask you when they change\./;
const SAME = /governance fingerprint [0-9a-f]{12}, the same as the one Calmer stored/;
const RENAMED = /This repository was renamed\. Its Calmer settings are still under github\.com\/acme\/widgets\. Run: calmer config move github\.com\/acme\/widgets github\.com\/acme\/gadgets\./;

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
      const tail = /^repos\/acme\/(?:widgets|gadgets)(.*)$/.exec(path)?.[1];
      if (tail === undefined) throw new Error(`unexpected ${method} ${path}`);
      if (tail === "") return answer({ ...REPO, node_id: state.nodeId });
      if (tail.startsWith("/rules/branches/")) return answer(rulesOf(state));
      if (tail === "/rulesets/7") return answer({ current_user_can_bypass: "never" });
      if (tail.startsWith("/labels")) return answer([]);
      throw new Error(`unexpected ${method} ${path}`);
    },
    graphql: async () => answer({ data: { repository: { issueTypes: { nodes: [{ name: "Task" }] } } } }),
  };
}

function setUp(t, repos = ["acme/widgets"]) {
  const state = { checks: ["build"], failing: false, nodeId: NODE_ID };
  const transport = transportOver(state);
  const registry = Object.freeze([Object.freeze({ ...githubHost, create: (options) => githubHost.create({ ...options, transport }) })]);
  const world = composeWorld(t, { registry, repos });
  process.env.CALMER_TEST_ACCOUNT = world.account;
  const fileOf = (name) => join(world.home, "repos", "github.com", "acme", name, "fingerprint.json");
  const doctor = (...flags) => world.inProcess(["doctor", "--all", ...flags]);
  return { state, world, fileOf, doctor, file: fileOf("widgets") };
}

const nodeIdOfRepository = (world, name) => JSON.parse(execFileSync(join(world.fake.binDir, "gh"), ["api", `repos/acme/${name}`], { encoding: "utf8", env: world.env })).node_id;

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

test("a renamed repository shows the rename line, config move carries the stored fingerprint, and the next run is the same", async (t) => {
  const { world, state, file, fileOf, doctor } = setUp(t, ["acme/widgets", "acme/gadgets"]);
  state.nodeId = nodeIdOfRepository(world, "gadgets");
  assert.match((await doctor()).out, STORED);
  const baseline = readFileSync(file);
  assert.equal(JSON.parse(baseline).nodeId, state.nodeId);

  gitIn(world.repo, "remote", "set-url", "origin", "https://github.com/acme/gadgets.git");
  const renamed = await doctor();
  assert.match(renamed.out, RENAMED);
  assert.doesNotMatch(renamed.out, STORED);
  assert.equal(existsSync(fileOf("gadgets")), false);
  assert.equal(readFileSync(file).equals(baseline), true);

  const planned = await world.inProcess(["config", "move", "github.com/acme/widgets", "github.com/acme/gadgets"]);
  assert.equal(planned.exit, 0, planned.out + planned.err);
  assert.equal(existsSync(fileOf("gadgets")), false);
  assert.equal(readFileSync(file).equals(baseline), true);
  const previewId = /--apply ([0-9a-f]{16})/.exec(planned.out)[1];
  const moved = await world.inProcess(["config", "move", "github.com/acme/widgets", "github.com/acme/gadgets", "--apply", previewId]);
  assert.equal(moved.exit, 0, moved.out + moved.err);
  assert.match(moved.out, /moved the stored fingerprint of the rules/);
  assert.equal(readFileSync(fileOf("gadgets")).equals(baseline), true);
  assert.equal(existsSync(file), false);

  const after = await doctor();
  assert.match(after.out, SAME);
  assert.doesNotMatch(after.out, RENAMED);
  assert.equal(readFileSync(fileOf("gadgets")).equals(baseline), true);
});
