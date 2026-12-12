import assert from "node:assert/strict";
import test from "node:test";
import { createFakeStore, memoryLedger, planOf } from "./lib/fake-store.mjs";
import { tempDir } from "./lib/files.mjs";
import { load } from "./lib/load.mjs";

const { syncPlan, createPacer } = await load("providers/github/plan-sync.mjs");
const { parseManifest } = await load("core/acceptance/plan-manifest.mjs");
const item = (key, extra = {}) => ({ key, title: `Title ${key}`, ...extra });
const manifestOf = (items, extra) => parseManifest(JSON.stringify(planOf(items, extra)), tempDir());
const tree = () => [item("EPIC", { type: "Epic" }), item("A", { parent: "EPIC", type: "Task" }), item("B", { parent: "EPIC", type: "Task", blocked_by: ["A"] })];
const instant = { pace: async () => {} };
const sync = (store, manifest, options = {}) => syncPlan({ store, manifest, ledger: options.ledger ?? memoryLedger(), ...instant, ...options });

test("a plan creates parents first, links the blocker and reads everything back", async () => {
  const store = createFakeStore();
  const result = await sync(store, manifestOf(tree()));
  assert.equal(result.exit, 0);
  assert.deepEqual(store.issues.map((issue) => issue.title), ["Title EPIC", "Title A", "Title B"]);
  assert.equal(store.issues[2].blockedBy[0], store.issues[1].id);
  assert.equal(store.issues[1].parentId, store.issues[0].id);
  assert.equal(store.issues[0].typeName, "Epic");
  assert.match(result.lines.at(-1), /3 created, 0 adopted, 0 unchanged/);
});

test("one createIssue call carries the type, parent, labels, fields and milestone", async () => {
  const store = createFakeStore({ fields: [{ id: "F1", name: "Priority", dataType: "TEXT" }] });
  await sync(store, manifestOf([item("EPIC", { type: "Epic" }), item("A", { parent: "EPIC", type: "Task", labels: ["area:core"], fields: { Priority: "P1" } })], { release: "v1" }), { milestone: "planned" });
  const input = store.issues[1].input;
  assert.deepEqual([input.issueTypeId, input.parentIssueId, input.labelIds, input.issueFields, input.milestoneId], ["T_Task", "I_1", ["L_area:core"], [{ fieldId: "F1", textValue: "P1" }], "M_v1"]);
  assert.match(input.body, /<!-- plan=p1:A -->\n$/);
});

test("a second run creates nothing, writes no ledger and makes no create call", async () => {
  const store = createFakeStore();
  const ledger = memoryLedger();
  const manifest = manifestOf(tree());
  await sync(store, manifest, { ledger });
  const writes = ledger.writes;
  const again = await sync(store, manifest, { ledger });
  assert.equal(again.exit, 0);
  assert.equal(store.calls.filter((call) => call === "create").length, 3);
  assert.equal(ledger.writes, writes);
  assert.match(again.lines.at(-1), /0 created, 0 adopted, 3 unchanged/);
});

test("a dry run writes nothing and prints the planned actions", async () => {
  const store = createFakeStore();
  const ledger = memoryLedger();
  const result = await sync(store, manifestOf(tree()), { ledger, dryRun: true });
  assert.equal(result.exit, 0);
  assert.equal(store.calls.includes("create"), false);
  assert.equal(ledger.writes, 0);
  assert.match(result.lines.join("\n"), /would create EPIC[\s\S]*would create B .*blocked by A/);
  assert.match(result.lines.at(-1), /3 to create, 0 kept; nothing was written/);
});

test("a cycle exits 1 before any call to the tracker", async () => {
  const store = createFakeStore();
  const result = await sync(store, manifestOf([item("A", { blocked_by: ["B"] }), item("B", { blocked_by: ["A"] })]));
  assert.equal(result.exit, 1);
  assert.deepEqual(store.calls, []);
});

test("an owner without the Epic type gets the type:epic label", async () => {
  const store = createFakeStore({ types: ["Task"] });
  const result = await sync(store, manifestOf([item("EPIC", { type: "Epic" })]));
  assert.equal(result.exit, 0);
  assert.deepEqual(store.issues[0].labels, ["type:epic"]);
  assert.equal(store.issues[0].input.issueTypeId, undefined);
});

test("a missing fallback label, label or field refuses the whole plan before any create", async () => {
  const cases = [
    [createFakeStore({ types: [], labels: [] }), [item("E", { type: "Epic" })], /type:epic does not exist/],
    [createFakeStore(), [item("A", { labels: ["nope"] })], /label "nope" does not exist/],
    [createFakeStore(), [item("A", { fields: { Effort: 3 } })], /issue field "Effort" is not available/],
  ];
  for (const [store, items, pattern] of cases) {
    const result = await sync(store, manifestOf(items));
    assert.equal(result.exit, 1);
    assert.match(result.lines.join("\n"), pattern);
    assert.equal(store.calls.includes("create"), false);
  }
});

test("a field that GitHub accepted but did not store fails the run and names the field", async () => {
  const store = createFakeStore({ fields: [{ id: "F1", name: "Priority", dataType: "TEXT" }], dropFields: true });
  const result = await sync(store, manifestOf([item("A", { fields: { Priority: "P1" } })]));
  assert.equal(result.exit, 1);
  assert.match(result.lines.join("\n"), /mismatch A #1: field "Priority" holds "", not "P1"/);
});

test("a dropped blocker edge fails the run and names the blocker", async () => {
  const result = await sync(createFakeStore({ dropBlocked: true }), manifestOf([item("A"), item("B", { blocked_by: ["A"] })]));
  assert.equal(result.exit, 1);
  assert.match(result.lines.join("\n"), /mismatch B #2: the blocker #1 is missing/);
});

test("C152: a create that ended with an unknown outcome is resolved by the creator's own marker", async () => {
  const store = createFakeStore({ loseNext: 1 });
  const ledger = memoryLedger();
  const result = await sync(store, manifestOf([item("A")]), { ledger });
  assert.equal(result.exit, 0);
  assert.equal(store.issues.length, 1);
  assert.match(result.lines.at(-1), /0 created, 1 adopted/);
  assert.equal(ledger.value.items.A.number, 1);
  assert.deepEqual(ledger.value.pending, {});
});

test("C152: a marker from another author is listed as foreign and never adopted", async () => {
  const foreign = [{ number: 99, id: "I_99", url: "u", author: "mallory", body: "x <!-- plan=p1:A --> y" }];
  const store = createFakeStore({ foreign });
  const result = await sync(store, manifestOf([item("A")]));
  assert.equal(result.exit, 0);
  assert.match(result.lines.join("\n"), /foreign: #99 by mallory carries plan=p1:A and was not adopted/);
  assert.equal(store.issues.length, 1);
  assert.match(result.lines.at(-1), /1 created, 0 adopted/);
});

test("C152: an unknown outcome with only a foreign marker is treated as not done and keeps the key pending", async () => {
  const foreign = [{ number: 99, id: "I_99", url: "u", author: "mallory", body: "<!-- plan=p1:A -->" }];
  const store = createFakeStore({ foreign, loseNext: -1 });
  const ledger = memoryLedger();
  const result = await sync(store, manifestOf([item("A")]), { ledger });
  assert.equal(result.exit, 1);
  assert.match(result.lines.join("\n"), /A: the create ended with an unknown outcome/);
  assert.deepEqual(Object.keys(ledger.value.pending), ["A"]);
  assert.deepEqual(ledger.value.items, {});
});

test("a definite rejection fails the key and clears its pending record", async () => {
  const store = createFakeStore({ rejectNext: 1 });
  const ledger = memoryLedger();
  const result = await sync(store, manifestOf([item("A")]), { ledger });
  assert.equal(result.exit, 1);
  assert.match(result.lines.join("\n"), /A: Title can't be blank/);
  assert.deepEqual(ledger.value.pending, {});
});

test("a damaged ledger or a ledger of another plan is refused", async () => {
  for (const value of [{ v: 1, plan_id: "other", repo: "o/r", items: {}, pending: {} }, { v: 1, plan_id: "p1", repo: "o/r", items: { A: { number: "x" } }, pending: {} }, { v: 9 }]) {
    const result = await sync(createFakeStore(), manifestOf([item("A")]), { ledger: memoryLedger(value) });
    assert.equal(result.exit, 1);
    assert.match(result.lines[0], /ledger is damaged or belongs to another plan/);
  }
});

test("the milestone answer never creates one even when the plan names a release", async () => {
  const store = createFakeStore();
  await sync(store, manifestOf([item("A")], { release: "v1" }), { milestone: "never" });
  assert.equal(store.calls.some((call) => call.startsWith("milestone")), false);
  const any = createFakeStore();
  await sync(any, manifestOf([item("A")]), { milestone: "any" });
  assert.deepEqual(any.calls.filter((call) => call.startsWith("milestone")), ["milestone:p1"]);
  const planned = createFakeStore();
  await sync(planned, manifestOf([item("A")], { release: "v1" }), { milestone: "planned" });
  assert.deepEqual(planned.calls.filter((call) => call.startsWith("milestone")), ["milestone:v1"]);
  const quiet = createFakeStore();
  await sync(quiet, manifestOf([item("A")]), { milestone: "planned" });
  assert.equal(quiet.calls.some((call) => call.startsWith("milestone")), false);
  const unknown = createFakeStore();
  await sync(unknown, manifestOf([item("A")], { release: "v1" }), { milestone: "always" });
  assert.equal(unknown.calls.some((call) => call.startsWith("milestone")), false);
});

test("a placeholder in a body is replaced by the number of the issue it names", async () => {
  const store = createFakeStore();
  await sync(store, manifestOf([item("A", { body: "after {{B}}" }), item("B")]));
  assert.match(store.issues[1].body, /^after #1\n/);
});

test("the pacer keeps no hour above 400 creations and every create at least a second apart", async () => {
  let clock = 0;
  const stamps = [];
  const pace = createPacer({ now: () => clock, sleep: async (ms) => { clock += ms; } });
  for (let index = 0; index < 500; index += 1) {
    await pace();
    stamps.push(clock);
  }
  for (let index = 1; index < stamps.length; index += 1) assert.ok(stamps[index] - stamps[index - 1] >= 1000);
  for (const start of stamps) assert.ok(stamps.filter((stamp) => stamp >= start && stamp < start + 3_600_000).length <= 400);
});

test("a type label the repository lacks is refused before any create", async () => {
  const store = createFakeStore();
  const result = await sync(store, manifestOf([item("A", { labels: ["type:bug"] })]));
  assert.equal(result.exit, 1);
  assert.match(result.lines[0], /refused: A: label "type:bug" does not exist: run calmer validate labels --fix/);
  assert.equal(store.calls.includes("create"), false);
});

const SINCE = "2026-01-01T00:00:00.000Z";
const pendingLedger = (...keys) => memoryLedger({ v: 1, plan_id: "p1", repo: "o/r", items: {}, pending: Object.fromEntries(keys.map((key) => [key, { since: SINCE }])) });

test("R2-RQ-2: an unknown outcome is resolved by a consistent listing, so a lagging search index does not hide the issue", async () => {
  const store = createFakeStore({ loseNext: 1, searchLag: 5 });
  const ledger = memoryLedger();
  const result = await sync(store, manifestOf([item("A")]), { ledger });
  assert.equal(result.exit, 0, result.lines.join("\n"));
  assert.equal(store.issues.length, 1);
  assert.match(result.lines.at(-1), /0 created, 1 adopted/);
  assert.deepEqual(ledger.value.pending, {});
});

test("R2-RQ-2: a rerun after an unknown outcome adopts the stored issue and does not create a second one while the search index lags", async () => {
  const store = createFakeStore({ loseNext: 1, searchLag: 5, listFailsNext: 1 });
  const ledger = memoryLedger();
  const manifest = manifestOf([item("A")]);
  await assert.rejects(() => sync(store, manifest, { ledger }), /Bad Gateway/);
  assert.deepEqual(Object.keys(ledger.value.pending), ["A"]);
  assert.equal(store.issues.length, 1);
  const again = await sync(store, manifest, { ledger });
  assert.equal(again.exit, 0, again.lines.join("\n"));
  assert.equal(store.issues.length, 1);
  assert.equal(store.calls.filter((call) => call === "create").length, 1);
  assert.match(again.lines.at(-1), /0 created, 1 adopted/);
  assert.deepEqual(ledger.value.pending, {});
});

test("R2-RQ-2: a key with a pending record is listed before it is created, and a listing that finds nothing lets the create go on", async () => {
  const store = createFakeStore();
  const result = await sync(store, manifestOf([item("A")]), { ledger: pendingLedger("A") });
  assert.equal(result.exit, 0, result.lines.join("\n"));
  assert.ok(store.calls.indexOf("listCreated") < store.calls.indexOf("create"));
  assert.match(result.lines.at(-1), /1 created, 0 adopted/);
});

test("R2-RQ-2: a listing that fails keeps every key with a pending record from being created", async () => {
  const store = createFakeStore({ listFailsNext: 1 });
  const ledger = pendingLedger("A");
  await assert.rejects(() => sync(store, manifestOf([item("A"), item("B")]), { ledger }), /Bad Gateway/);
  assert.equal(store.calls.includes("create"), false);
  assert.deepEqual(Object.keys(ledger.value.pending), ["A"]);
});

test("R2-RQ-2: a run without a pending record makes no listing of its own issues", async () => {
  const store = createFakeStore();
  await sync(store, manifestOf([item("A")]));
  assert.equal(store.calls.includes("listCreated"), false);
});

test("R2-RQ-2: a pending record without a start time is a damaged ledger", async () => {
  const store = createFakeStore();
  const damaged = memoryLedger({ v: 1, plan_id: "p1", repo: "o/r", items: {}, pending: { A: {} } });
  const result = await sync(store, manifestOf([item("A")]), { ledger: damaged }).catch((error) => ({ exit: "threw", lines: [error.message] }));
  assert.equal(result.exit, 1);
  assert.match(result.lines[0], /ledger is damaged or belongs to another plan/);
  assert.equal(store.calls.includes("create"), false);
});
