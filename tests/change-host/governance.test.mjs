import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { fingerprintOf, createGovernance } from "../../plugins/calmer/skills/calmer/scripts/providers/github/governance.mjs";
import { LOCKED } from "../../plugins/calmer/skills/calmer/scripts/providers/github/labels.mjs";
import { IDENTITY, stubTransport } from "./transport-stub.mjs";

const REPO = { default_branch: "main", allow_squash_merge: true, allow_merge_commit: true, allow_rebase_merge: false, allow_auto_merge: true, delete_branch_on_merge: false, private: false, owner: { type: "Organization" } };
const approvals = (count, ruleset = 11) => ({ type: "pull_request", ruleset_id: ruleset, parameters: { required_approving_review_count: count } });
const checks = (names, ruleset = 11) => ({ type: "required_status_checks", ruleset_id: ruleset, parameters: { required_status_checks: names.map((context) => ({ context })) } });
const LABELS = LOCKED.slice(0, 2).map(({ name, color, description }) => ({ name, color: color.toLowerCase(), description }));

function worldOf({ repo = {}, rules = [approvals(2), checks(["lint", "build"])], bypass = { 11: "never" }, types = ["Task", "Bug"], labels = LABELS, plan = { plan: { name: "team" } }, rest = [] } = {}) {
  const transport = stubTransport({
    rest: [
      ...rest,
      [/^GET repos\/acme\/widgets$/, { ...REPO, ...repo }],
      [/^GET repos\/acme\/widgets\/rules\/branches\//, rules],
      [/^GET repos\/acme\/widgets\/rulesets\/(\d+)$/, (_method, path) => ({ current_user_can_bypass: bypass[path.split("/").pop()] })],
      [/^GET repos\/acme\/widgets\/labels/, labels],
      [/^GET orgs\/acme$/, plan],
    ],
    graphql: [[/issueTypes/, { repository: { issueTypes: { nodes: types.map((name) => ({ name })) } } }]],
  });
  return { transport, governance: createGovernance({ transport, identity: IDENTITY }) };
}

const read = async (options, query) => worldOf(options).governance.read(query);

test("read gives the merge methods, the toggles, the approvals, the required checks and the bypass of the default branch", async () => {
  const facts = await read();
  assert.equal(facts.branch, "main");
  assert.deepEqual(facts.mergeMethods, ["squash", "merge"]);
  assert.equal(facts.autoMerge, true);
  assert.equal(facts.deleteBranchOnMerge, false);
  assert.equal(facts.requiredApprovals, 2);
  assert.deepEqual(facts.requiredChecks, ["build", "lint"]);
  assert.deepEqual(facts.bypass, ["never"]);
  assert.deepEqual(facts.issueTypes, ["Bug", "Task"]);
  assert.match(facts.fingerprint, /^[0-9a-f]{64}$/);
});

test("read asks for the rules of the branch it was given and not of the default branch", async () => {
  const { transport, governance } = worldOf();
  await governance.read({ branch: "release/1.0" });
  assert.ok(transport.calls.some((call) => call.subject === "GET repos/acme/widgets/rules/branches/release%2F1.0"));
});

test("read takes the strictest approval count of several rulesets and 0 when no rule asks for an approval", async () => {
  assert.equal((await read({ rules: [approvals(1, 11), approvals(3, 12)], bypass: { 11: "never", 12: "never" } })).requiredApprovals, 3);
  assert.equal((await read({ rules: [] })).requiredApprovals, 0);
});

test("read reports the bypass of every ruleset that applies, each once, and none when no ruleset applies", async () => {
  const facts = await read({ rules: [approvals(1, 11), checks(["build"], 12), approvals(1, 13)], bypass: { 11: "always", 12: "never", 13: "always" } });
  assert.deepEqual(facts.bypass, ["always", "never"]);
  assert.deepEqual((await read({ rules: [] })).bypass, []);
});

test("read says the merge queue is available when a rule names it, and says why it is not in the other cases", async () => {
  assert.equal((await read({ rules: [{ type: "merge_queue", ruleset_id: 12 }], bypass: { 12: "never" }, repo: { private: true } })).queue, "available");
  assert.equal((await read({ repo: { private: false } })).queue, "available");
  assert.equal((await read({ repo: { private: true } })).queue, "not available (private repo, plan: team)");
  assert.equal((await read({ repo: { private: true }, plan: { plan: { name: "enterprise" } } })).queue, "available");
  assert.match((await read({ repo: { owner: { type: "User" } } })).queue, /^not available \(repo owned by a person/);
});

test("read keeps going with an unknown plan when the organization cannot be read, and still gives the queue line", async () => {
  const facts = await read({ repo: { private: true }, rest: [[/^GET orgs\/acme$/, () => { throw new Error("403"); }]] });
  assert.equal(facts.queue, "not available (private repo, plan: unknown)");
});

test("an unreadable source is an error and never a partial answer", async () => {
  await assert.rejects(read({ rest: [[/^GET repos\/acme\/widgets\/rules\/branches\//, () => { throw new Error("HTTP 403"); }]] }), /403/);
  await assert.rejects(read({ rules: { message: "Not Found" } }), /no rule list for main/);
  await assert.rejects(read({ labels: [] , rest: [[/^GET repos\/acme\/widgets$/, () => { throw new Error("HTTP 500"); }]] }), /500/);
});

test("the fingerprint hashes the merge methods, delete-branch, auto-merge, required checks, issue types and the locked labels, in any order", async () => {
  const base = await read();
  const reordered = await read({ rules: [checks(["build", "lint"]), approvals(2)], types: ["Bug", "Task"] });
  assert.equal(reordered.fingerprint, base.fingerprint);
  for (const changed of [
    { repo: { allow_rebase_merge: true } },
    { repo: { delete_branch_on_merge: true } },
    { repo: { allow_auto_merge: false } },
    { rules: [approvals(2), checks(["lint", "build", "e2e"])] },
    { types: ["Bug"] },
    { labels: [{ ...LABELS[0], color: "000000" }, LABELS[1]] },
    { labels: [LABELS[0]] },
  ]) assert.notEqual((await read(changed)).fingerprint, base.fingerprint, JSON.stringify(changed));
});

test("the fingerprint ignores the approvals, the bypass and the queue, which are shown and not watched", async () => {
  const base = await read();
  const other = await read({ rules: [approvals(5), checks(["lint", "build"])], bypass: { 11: "always" }, repo: { private: true } });
  assert.equal(other.fingerprint, base.fingerprint);
});

test("fingerprintOf does not change the lists it is given", () => {
  const facts = { mergeMethods: ["squash", "merge"], deleteBranchOnMerge: false, autoMerge: true, requiredChecks: ["b", "a"], issueTypes: ["y", "x"], lockedLabels: ["2", "1"] };
  const before = JSON.stringify(facts);
  fingerprintOf(facts);
  assert.equal(JSON.stringify(facts), before);
});

test("read gives the node id of the repository, and null when GitHub gave none", async () => {
  assert.equal((await read({ repo: { node_id: "R_kgDOAbCdEf" } })).nodeId, "R_kgDOAbCdEf");
  assert.equal((await read()).nodeId, null);
  assert.equal((await read({ repo: { node_id: "" } })).nodeId, null);
  assert.equal((await read({ repo: { node_id: 7 } })).nodeId, null);
});

test("read gives the six watched inputs sorted, and the fingerprint is the sha256 of exactly that object", async () => {
  const facts = await read();
  assert.deepEqual(Object.keys(facts.watched), ["mergeMethods", "deleteBranchOnMerge", "autoMerge", "requiredChecks", "issueTypes", "lockedLabels"]);
  assert.deepEqual(facts.watched.mergeMethods, ["merge", "squash"]);
  assert.deepEqual(facts.watched.requiredChecks, ["build", "lint"]);
  assert.deepEqual(facts.watched.issueTypes, ["Bug", "Task"]);
  assert.equal(facts.watched.autoMerge, true);
  assert.equal(facts.watched.deleteBranchOnMerge, false);
  assert.equal(facts.watched.lockedLabels.length, LABELS.length);
  assert.ok(facts.watched.lockedLabels.every((entry) => entry.split("|").length >= 3));
  assert.equal(facts.fingerprint, createHash("sha256").update(JSON.stringify(facts.watched)).digest("hex"));
});

test("the node id is not part of the fingerprint, so a rename or a transfer keeps the same rules", async () => {
  assert.equal((await read({ repo: { node_id: "R_kgDOAbCdEf" } })).fingerprint, (await read()).fingerprint);
});

test("a missing transport is refused at the composition root", () => {
  assert.throws(() => createGovernance({ transport: null, identity: IDENTITY }), /needs a transport/);
});
