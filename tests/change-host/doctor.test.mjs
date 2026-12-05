import assert from "node:assert/strict";
import { test } from "node:test";
import { discoverNames } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/discover.mjs";
import { doctorChecks, governanceChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/change-host.mjs";
import { fail as failLine, ok as okLine } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/lines.mjs";
import { bytesOf, portsOf, storedRecord, tmpHome } from "./record-world.mjs";

const FACTS = { branch: "main", mergeMethods: ["squash", "merge"], autoMerge: true, deleteBranchOnMerge: false, requiredApprovals: 2, requiredChecks: ["build", "lint"], bypass: ["never"], queue: "available", fingerprint: "0123456789abcdef".repeat(4) };
const readerOf = (facts, calls = []) => ({ read: async (...args) => { calls.push(args); return { ...FACTS, ...facts }; } });
const lineOf = (lines, id) => lines.find((entry) => entry.id === id);

test("the check is found by the doctor under the name change-host", () => {
  assert.ok(discoverNames().includes("change-host"));
});

test("a context with no reader for the rules gets no line, and neither does a reader that cannot read", async () => {
  assert.deepEqual(await governanceChecks({}), []);
  assert.deepEqual(await governanceChecks({ governance: null }), []);
  assert.deepEqual(await governanceChecks({ governance: {} }), []);
  assert.deepEqual(await doctorChecks({}), []);
});

test("the rules of the default branch give five lines: methods, approvals and checks, bypass, queue and fingerprint", async () => {
  const calls = [];
  const lines = await governanceChecks({ governance: readerOf({}, calls) });
  assert.deepEqual(lines.map((entry) => [entry.id, entry.level]), [["change-host.merge-methods", "ok"], ["change-host.required", "ok"], ["change-host.bypass", "ok"], ["change-host.queue", "ok"], ["change-host.fingerprint", "ok"]]);
  assert.equal(lineOf(lines, "change-host.merge-methods").message, "merge methods on: squash, merge; auto-merge on; delete branch on merge off");
  assert.equal(lineOf(lines, "change-host.required").message, "main needs 2 approvals and the checks build, lint");
  assert.equal(lineOf(lines, "change-host.bypass").message, "your account cannot bypass the rules of main");
  assert.equal(lineOf(lines, "change-host.queue").message, "merge queue: available");
  assert.equal(lineOf(lines, "change-host.fingerprint").message, "governance fingerprint 0123456789ab");
  assert.equal(calls.length, 1);
});

test("a bypass that is not never is a warning that names it, and no ruleset is said plainly", async () => {
  const open = lineOf(await governanceChecks({ governance: readerOf({ bypass: ["never", "always", "pull_requests_only"] }) }), "change-host.bypass");
  assert.equal(open.level, "warn");
  assert.equal(open.message, "your account can bypass the rules of main (always, pull_requests_only); Calmer never uses a bypass");
  const none = lineOf(await governanceChecks({ governance: readerOf({ bypass: [] }) }), "change-host.bypass");
  assert.equal(none.level, "ok");
  assert.equal(none.message, "no ruleset applies to main, so there is nothing to bypass");
});

test("the wording follows the counts: one approval, one check, none of either, and no merge method at all", async () => {
  const one = lineOf(await governanceChecks({ governance: readerOf({ requiredApprovals: 1, requiredChecks: ["build"] }) }), "change-host.required");
  assert.equal(one.message, "main needs 1 approval and the check build");
  const none = lineOf(await governanceChecks({ governance: readerOf({ requiredApprovals: 0, requiredChecks: [] }) }), "change-host.required");
  assert.equal(none.message, "main needs no approval and no check");
  const methods = lineOf(await governanceChecks({ governance: readerOf({ mergeMethods: [], autoMerge: false, deleteBranchOnMerge: true }) }), "change-host.merge-methods");
  assert.equal(methods.level, "warn");
  assert.equal(methods.message, "merge methods on: none; auto-merge off; delete branch on merge on");
});

test("a queue that is not available is shown with its reason", async () => {
  const queue = lineOf(await governanceChecks({ governance: readerOf({ queue: "not available (private repo, plan: team)" }) }), "change-host.queue");
  assert.equal(queue.message, "merge queue: not available (private repo, plan: team)");
});

test("an unreadable source is one failing line with the first line of the error, and the check does not throw", async () => {
  const governance = { read: async () => { throw new Error("HTTP 403: forbidden\nsecond line that must not show"); } };
  const lines = await governanceChecks({ governance });
  assert.equal(lines.length, 1);
  assert.equal(lines[0].id, "change-host.governance");
  assert.equal(lines[0].level, "fail");
  assert.equal(lines[0].message, "the rules of this repository could not be read: HTTP 403: forbidden; the stored fingerprint was not changed");
});

test("the line that says the stored fingerprint was not changed is true: the stored file keeps its exact bytes", async () => {
  const home = tmpHome();
  const path = await storedRecord(home);
  const before = bytesOf(path);
  const governance = { read: async () => { throw new Error("HTTP 403: forbidden"); } };
  const lines = await governanceChecks(portsOf(home, governance));
  assert.match(lines[0].message, /; the stored fingerprint was not changed$/);
  assert.equal(bytesOf(path), before);
  assert.notEqual(before, "");
});

test("doctorChecks reads the reader from the ports", async () => {
  const lines = await doctorChecks({ governance: readerOf({}) });
  assert.equal(lines.length, 5);
});

const AUTHORITY_KEYS = ["permissions.merge", "permissions.auto_merge"];
const authorityRegistry = new Map(AUTHORITY_KEYS.map((id) => [id, { id, layers: ["global", "org", "repo"], default: "ask" }]));
const requiredAt = async (facts, set) => lineOf(await governanceChecks({ governance: readerOf(facts), registry: authorityRegistry, layersRead: { layers: [{ scope: "global", active: true, set }] } }), "change-host.required");

test("a scoped merge or auto-merge with no required check is an error that names the key and the branch", async () => {
  for (const key of AUTHORITY_KEYS) {
    const line = await requiredAt({ requiredChecks: [] }, { [key]: "scoped" });
    assert.equal(line.level, failLine("x", "y").level, key);
    assert.ok(line.message.includes(key), line.message);
    assert.ok(line.message.includes("main"), line.message);
  }
});

test("both keys scoped with no required check are both named in the one error", async () => {
  const line = await requiredAt({ requiredChecks: [] }, { "permissions.merge": "scoped", "permissions.auto_merge": "scoped" });
  assert.equal(line.level, failLine("x", "y").level);
  for (const key of AUTHORITY_KEYS) assert.ok(line.message.includes(key), line.message);
});

test("a scoped key with one required check, or no check with ask or never, stays ok", async () => {
  const okLevel = okLine("x", "y").level;
  assert.equal((await requiredAt({ requiredChecks: ["build"] }, { "permissions.merge": "scoped" })).level, okLevel);
  assert.equal((await requiredAt({ requiredChecks: [] }, { "permissions.merge": "ask", "permissions.auto_merge": "never" })).level, okLevel);
  assert.equal((await requiredAt({ requiredChecks: [] }, {})).level, okLevel);
});

test("a doctor run that cannot read the settings keeps the line ok instead of guessing", async () => {
  const line = lineOf(await governanceChecks({ governance: readerOf({ requiredChecks: [] }) }), "change-host.required");
  assert.equal(line.level, okLine("x", "y").level);
});
