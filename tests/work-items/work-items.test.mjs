import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { memoryLedger, planOf } from "./lib/fake-store.mjs";
import { tempDir } from "./lib/files.mjs";
import { createFakeTransport } from "./lib/fake-transport.mjs";
import { SKILL, load } from "./lib/load.mjs";

const provider = await load("providers/github/work-items.mjs");
const { syncPlan } = await load("providers/github/plan-sync.mjs");
const { parseManifest } = await load("core/acceptance/plan-manifest.mjs");
const identity = { host: "github.com", owner: "o", repo: "r" };
const entry = (key, extra = {}) => ({ key, title: `Title ${key}`, ...extra });

test("every document in the folder loads and holds exactly one named operation", () => {
  const names = readdirSync(join(SKILL, "assets", "documents", "work-items")).filter((name) => name.endsWith(".graphql")).map((name) => name.slice(0, -8));
  assert.ok(names.length >= 9);
  for (const name of names) assert.equal((provider.document(name).match(/^(?:query|mutation) \w+/gm) ?? []).length, 1, name);
});

test("preflight reads the labels across pages and the types and fields by owner kind", async () => {
  const transport = createFakeTransport({ labels: ["a", "b", "c", "d", "e"], fields: [{ id: "F1", name: "Priority", dataType: "TEXT" }] });
  const pre = await provider.preflight(transport, { owner: "o", repo: "r" });
  assert.deepEqual([...pre.labels.keys()], ["a", "b", "c", "d", "e"]);
  assert.deepEqual([[...pre.types.keys()], pre.viewer, pre.repositoryId, pre.ownerKind, [...pre.fields.keys()]], [["Epic", "Task"], "me", "R1", "organization", ["Priority"]]);
  assert.equal(transport.log.filter((name) => name === "WorkItemsPreflightRepo").length, 3);
  const user = createFakeTransport({ ownerKind: "User" });
  const mine = await provider.preflight(user, { owner: "o", repo: "r" });
  assert.deepEqual([mine.ownerKind, mine.types.size, mine.fields.size], ["user", 0, 0]);
  assert.ok(user.log.includes("WorkItemsPreflightUser"));
});

test("addBlockedBy tolerates an existing edge and rethrows other errors", async () => {
  const transport = createFakeTransport();
  await provider.createIssue(transport, { title: "a", body: "" });
  await provider.createIssue(transport, { title: "b", body: "" });
  const input = { issueId: "I_2", blockingIssueId: "I_1" };
  assert.deepEqual(await provider.addBlockedBy(transport, input), { added: true });
  assert.deepEqual(await provider.addBlockedBy(transport, input), { added: false });
  await assert.rejects(() => provider.addBlockedBy(transport, { issueId: "nope", blockingIssueId: "I_1" }), TypeError);
});

const marked = (id, number, body, extra = {}) => ({ id, number, url: `u${number}`, body, author: { login: "mallory" }, ...extra });

test("C152: the marker search asks for the plan only, and only markers of the plan count", async () => {
  const transport = createFakeTransport({ extraIssues: [marked("I_9", 9, "<!-- plan=p1:K1 --> <!-- plan=other:K2 --> <!-- plan=p1:K3 -->")] });
  const hits = await provider.findMarked(transport, { owner: "o", repo: "r", planId: "p1" });
  assert.deepEqual(hits.map((hit) => [hit.key, hit.author, hit.number]), [["K1", "mallory", 9], ["K3", "mallory", 9]]);
  assert.equal(transport.calls.find((call) => call.name === "WorkItemsMarked").variables.query, 'repo:o/r is:issue "plan=p1:" in:body');
});

test("R2-RQ-2: the creator listing reads REST, keeps to the creator, skips pull requests and follows every page", async () => {
  const rows = Array.from({ length: 101 }, (_, index) => marked(`I_${index}`, index + 1, `<!-- plan=p1:K${index} -->`));
  const transport = createFakeTransport({ extraIssues: [...rows, marked("P_1", 500, "<!-- plan=p1:PR -->", { pull_request: {} }), marked("I_f", 501, "<!-- plan=p1:FOREIGN -->", { author: { login: "other" } })] });
  const hits = await provider.findMarked(transport, { owner: "o", repo: "r", planId: "p1", since: "2026-01-01T00:00:00.000Z", creator: "mallory" });
  assert.equal(hits.length, 101);
  assert.deepEqual([hits[0].key, hits[0].id, hits[0].url, hits[100].number], ["K0", "I_0", "u1", 101]);
  assert.equal(transport.calls.some((call) => call.name === "WorkItemsMarked"), false);
  const paths = transport.calls.filter((call) => call.name.startsWith("GET repos/o/r/issues?")).map((call) => call.name);
  assert.equal(paths.length, 2);
  assert.match(paths[0], /creator=mallory&since=2025-12-31T23%3A55%3A00\.000Z&state=all&per_page=100&page=1$/);
});

test("R2-RQ-2: a creator listing that does not end within its page limit fails and does not guess", async () => {
  const rows = Array.from({ length: 5001 }, (_, index) => marked(`I_${index}`, index + 1, "no marker"));
  const transport = createFakeTransport({ extraIssues: rows });
  await assert.rejects(() => provider.findMarked(transport, { owner: "o", repo: "r", planId: "p1", since: "2026-01-01T00:00:00.000Z", creator: "mallory" }), /more than 5000 issues of mallory changed since/);
});

test("the issue listing follows every page", async () => {
  const extra = Array.from({ length: 5 }, (_, index) => ({ id: `E${index}`, number: 50 + index, url: "u", title: "t", state: "OPEN", body: "b", author: { login: "x" }, labels: { nodes: [] }, blockedBy: { nodes: [] } }));
  const listed = await provider.listIssues(createFakeTransport({ extraIssues: extra }), { owner: "o", repo: "r" });
  assert.deepEqual(listed.map((row) => row.number), [50, 51, 52, 53, 54]);
});

test("a whole plan runs through the real documents and a rerun makes no create call", async () => {
  const transport = createFakeTransport({ fields: [{ id: "F1", name: "Priority", dataType: "TEXT" }] });
  const store = provider.createWorkItems({ transport, identity, login: "me" });
  assert.deepEqual(["get", "list", "create", "claim"].map((name) => typeof store[name]), ["function", "function", "function", "function"]);
  const manifest = parseManifest(JSON.stringify(planOf([entry("EPIC", { type: "Epic" }), entry("A", { parent: "EPIC", type: "Task", labels: ["area:core"], fields: { Priority: "P1" } }), entry("B", { parent: "EPIC", blocked_by: ["A"] })])), tempDir());
  const ledger = memoryLedger();
  const first = await syncPlan({ store, manifest, ledger, pace: async () => {} });
  assert.equal(first.exit, 0, first.lines.join("\n"));
  assert.deepEqual(transport.issues.map((issue) => [issue.typeName, issue.parentId, issue.labelNames]), [["Epic", null, []], ["Task", "I_1", ["area:core"]], [null, "I_1", []]]);
  const creates = transport.log.filter((name) => name === "CreateIssue").length;
  const again = await syncPlan({ store, manifest, ledger, pace: async () => {} });
  assert.equal(again.exit, 0);
  assert.equal(transport.log.filter((name) => name === "CreateIssue").length, creates);
  assert.match(again.lines.at(-1), /0 created/);
});

test("the claim port refuses a blocked issue through the real documents", async () => {
  const transport = createFakeTransport();
  const store = provider.createWorkItems({ transport, identity, login: "me" });
  await store.create({ title: "blocker", body: "" });
  await store.create({ title: "blocked", body: "" });
  await store.addBlockedBy({ issueId: "I_2", blockingIssueId: "I_1" });
  const refused = await store.claim(2);
  assert.equal(refused.ok, false);
  assert.deepEqual(refused.blockers, [1]);
  assert.equal((await store.claim(1)).ok, true);
  assert.ok(transport.calls.some((call) => call.name === "POST repos/o/r/issues/1/assignees"));
});

test("labels, label writes and the milestone go through REST", async () => {
  const transport = createFakeTransport({ labels: ["a"] });
  const store = provider.createWorkItems({ transport, identity, login: "me" });
  assert.deepEqual(await store.labels(), [{ name: "a", color: "ffffff", description: "d0" }]);
  await store.createLabel({ name: "n", color: "ffffff", description: "d" });
  await store.archiveLabel("a/b", { new_name: "archived:a/b" });
  assert.equal(await store.ensureMilestone("v1"), "M1");
  assert.deepEqual(transport.calls.filter((call) => /^(POST|PATCH)/.test(call.name)).map((call) => call.name), ["POST repos/o/r/labels", "PATCH repos/o/r/labels/a%2Fb", "POST repos/o/r/milestones"]);
});

test("the claim port reads the assignees through the real blockers document", async () => {
  const transport = createFakeTransport();
  const store = provider.createWorkItems({ transport, identity, login: "me" });
  assert.match(provider.document("blockers"), /assignees\(first: \d+\) \{ nodes \{ login \} \}/);
  await store.create({ title: "held", body: "" });
  transport.issues[0].assignees = ["amy"];
  const claimed = await store.claim(1);
  assert.deepEqual([claimed.ok, claimed.assignees], [true, ["amy"]]);
});

test("a milestone on the second page of the listing is found without a create", async () => {
  const milestones = Array.from({ length: 150 }, (_, index) => ({ title: `m${index + 1}`, node_id: `MI_${index + 1}` }));
  const transport = createFakeTransport({ milestones });
  assert.equal(await provider.ensureMilestone(transport, { owner: "o", repo: "r", title: "m150" }), "MI_150");
  assert.equal(transport.calls.filter((call) => call.name.startsWith("POST")).length, 0);
});
