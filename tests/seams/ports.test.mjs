import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  CLIENT_FACTS, NEUTRAL_ENUMS, CHANGE_HOST_METHODS, CHANGE_HOST_TOOLS, PERSON_KEYS, REVIEW_REASONS, SNAPSHOT_KEYS, WORK_ITEM_METHODS, WORK_ITEM_TOOLS, capabilityOf, checkClientAdapter, checkPerson, checkProvider, checkSnapshot, checkUpstream,
  createClientAdapter, providerCapabilities,
} from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { createFakeClient } from "../helpers/fake-client.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { createFakeUpstream } from "../helpers/fake-upstream.mjs";
import { runProviderContract } from "./lib/provider-contract.mjs";
import { REPO_ROOT } from "./lib/tmp.mjs";

const golden = (name) => JSON.parse(readFileSync(join(REPO_ROOT, "tests/fixtures/contracts", name), "utf8"));
const PORTS_SPEC = ["openspec/specs/core/ports/spec.md", "openspec/changes/core-seams/specs/core/ports/spec.md"].map((path) => join(REPO_ROOT, path)).find((path) => existsSync(path));
const listedKeys = (text, shape) => new RegExp(`${shape}\\{([^}]+)\\}`).exec(text)[1].split(",").map((key) => key.trim());

test("the neutral enums are frozen and equal their golden fixture", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(NEUTRAL_ENUMS)), golden("enums.json"));
  assert.ok(Object.isFrozen(NEUTRAL_ENUMS));
  assert.ok(Object.isFrozen(NEUTRAL_ENUMS.mergeState));
  assert.equal(REVIEW_REASONS.length, 23);
  assert.deepEqual([...REVIEW_REASONS], golden("reasons.json").values);
});

test("a snapshot fixture validates and a missing headPushedAt or a Person with no kind fails", () => {
  const snapshot = golden("snapshot.json");
  assert.deepEqual(checkSnapshot(snapshot), []);
  const { headPushedAt, ...without } = snapshot;
  assert.deepEqual(checkSnapshot(without), ["headPushedAt is missing"]);
  const { kind, ...noKind } = snapshot.author;
  assert.match(checkSnapshot({ ...snapshot, author: noKind }).join("\n"), /snapshot\.author\.kind must be one of human, bot, app, unknown/);
  assert.match(checkPerson(noKind).join("\n"), /person\.kind/);
});

test("the spec sentence that freezes the snapshot and the person names exactly the keys that the code requires", () => {
  const spec = readFileSync(PORTS_SPEC, "utf8");
  assert.deepEqual(listedKeys(spec, "ChangeSnapshot"), [...SNAPSHOT_KEYS]);
  assert.deepEqual(listedKeys(spec, "Person"), [...PERSON_KEYS]);
  assert.deepEqual(Object.keys(golden("snapshot.json")), [...SNAPSHOT_KEYS]);
});

test("a snapshot value outside a neutral enum is named, and unknown extra keys are ignored", () => {
  const snapshot = golden("snapshot.json");
  const bad = { ...snapshot, mergeState: "BLOCKED", extraColumn: 1, checks: [{ ...snapshot.checks[0], result: "action_required" }] };
  const problems = checkSnapshot(bad);
  assert.equal(problems.length, 2);
  assert.match(problems.join("\n"), /snapshot\.mergeState must be one of/);
  assert.match(problems.join("\n"), /snapshot\.checks\[0\]\.result must be null or one of/);
});

test("the snapshot carries every addition the specs freeze and each broken one is named", () => {
  const snapshot = golden("snapshot.json");
  assert.deepEqual([...NEUTRAL_ENUMS.viewerPermission], ["write", "read"]);
  assert.deepEqual([...NEUTRAL_ENUMS.severity], ["top", "lower"]);
  assert.ok(NEUTRAL_ENUMS.checkState.includes("missing"));
  assert.ok(NEUTRAL_ENUMS.mergeState.includes("conflicts") && !NEUTRAL_ENUMS.mergeState.includes("conflicting"));
  assert.ok(snapshot.checks.some((row) => row.state === "missing"));
  const named = (change) => checkSnapshot({ ...snapshot, ...change }).join("\n");
  const { viewerPermission, ...noPermission } = snapshot;
  assert.deepEqual(checkSnapshot(noPermission), ["viewerPermission is missing"]);
  assert.match(named({ viewerPermission: "admin" }), /snapshot\.viewerPermission must be one of write, read/);
  assert.match(named({ mergeState: "conflicting" }), /snapshot\.mergeState must be one of/);
  assert.match(named({ history: [] }), /snapshot\.history must be an object/);
  assert.match(named({ history: { ciRedHeads: [], reviewRedHeads: "x" } }), /snapshot\.history\.reviewRedHeads must be an array/);
  assert.match(named({ checks: [{ ...snapshot.checks[0], required: "yes" }] }), /snapshot\.checks\[0\]\.required must be a boolean/);
  assert.match(named({ checks: [{ ...snapshot.checks[0], attempt: "1" }] }), /snapshot\.checks\[0\]\.attempt must be null or an integer/);
  assert.match(named({ checks: [{ ...snapshot.checks[0], state: "pending" }] }), /snapshot\.checks\[0\]\.state must be one of queued, running, completed, missing/);
  assert.match(named({ reviews: [{ ...snapshot.reviews[0], author: undefined }] }), /snapshot\.reviews\[0\]\.author must be an object/);
  assert.match(named({ threads: [{ ...snapshot.threads[0], severity: "high" }] }), /snapshot\.threads\[0\]\.severity must be one of top, lower/);
  assert.match(named({ threads: [{ ...snapshot.threads[0], commenters: [{ ...snapshot.author, kind: undefined }] }] }), /snapshot\.threads\[0\]\.commenters\[0\]\.kind must be one of/);
  assert.match(named({ requested: [{ who: snapshot.author }] }), /snapshot\.requested\[0\]\.at must be a timestamp/);
  assert.match(named({ requested: [snapshot.author] }), /snapshot\.requested\[0\]\.who must be an object/);
});

test("a provider with workItems and no changeHost reads changeHost.merge as absent and makes no host call", () => {
  const provider = createFakeProvider({ offers: { changeHost: false, workItems: true } });
  assert.equal(capabilityOf(provider, "changeHost.merge"), undefined);
  assert.equal(typeof capabilityOf(provider, "workItems.get"), "function");
  assert.deepEqual([...providerCapabilities(provider)], ["work-items"]);
  assert.deepEqual(provider.calls, []);
});

test("a provider with an unknown member or a non-function member fails the shape check", () => {
  const provider = createFakeProvider();
  assert.match(checkProvider({ ...provider, changeHost: { ...provider.changeHost, teleport: () => 1 } }).join("\n"), /changeHost\.teleport is not a known member/);
  assert.match(checkProvider({ ...provider, probes: "no" }).join("\n"), /provider\.probes must be a function/);
  assert.match(checkProvider({ id: "" }).join("\n"), /provider\.id/);
});

test("a work-item store may carry the plan, label, validate and iteration tools, and a member on neither list is still refused", () => {
  const methods = Object.fromEntries(WORK_ITEM_METHODS.map((name) => [name, () => {}]));
  const tools = Object.fromEntries(WORK_ITEM_TOOLS.map((name) => [name, () => {}]));
  assert.deepEqual(checkProvider({ id: "store", workItems: { ...methods, ...tools } }), []);
  assert.deepEqual(checkProvider({ id: "store", workItems: { syncPlan: () => {} } }), []);
  assert.deepEqual(checkProvider({ id: "store", workItems: { ...methods, bogus: () => {} } }), ["provider.workItems.bogus is not a known member"]);
  assert.deepEqual(checkProvider({ id: "store", workItems: { ...methods, validateIssues: "yes" } }), ["provider.workItems.validateIssues must be a function"]);
  assert.deepEqual(checkProvider({ id: "host", changeHost: { syncPlan: () => {} } }), ["provider.changeHost.syncPlan is not a known member"]);
});

test("a change host may carry readText, a work-item store may not, and the required list holds no tool", () => {
  assert.deepEqual(checkProvider({ id: "host", changeHost: { readText: () => "" } }), []);
  assert.deepEqual(checkProvider({ id: "host", changeHost: { readText: "text" } }), ["provider.changeHost.readText must be a function"]);
  assert.deepEqual(checkProvider({ id: "store", workItems: { readText: () => "" } }), ["provider.workItems.readText is not a known member"]);
  assert.deepEqual(checkProvider({ id: "host", changeHost: { snapshot: () => ({}), teleport: () => 1 } }), ["provider.changeHost.teleport is not a known member"]);
  assert.deepEqual([...CHANGE_HOST_TOOLS], ["readText", "pullFor", "openPullsOfMine"]);
  assert.deepEqual(checkProvider({ id: "host", changeHost: { snapshot: () => ({}), openPullsOfMine: () => [] } }), []);
  assert.deepEqual(checkProvider({ id: "host", changeHost: { snapshot: () => ({}), openPullsOfMine: [] } }), ["provider.changeHost.openPullsOfMine must be a function"]);
  assert.ok(Object.isFrozen(CHANGE_HOST_TOOLS));
  assert.deepEqual(CHANGE_HOST_METHODS.filter((name) => CHANGE_HOST_TOOLS.includes(name)), []);
});

test("comments is a work-item tool and a change host may not carry it", () => {
  assert.deepEqual(checkProvider({ id: "store", workItems: { comments: () => [] } }), []);
  assert.deepEqual(checkProvider({ id: "host", changeHost: { comments: () => [] } }), ["provider.changeHost.comments is not a known member"]);
  assert.deepEqual(checkProvider({ id: "store", workItems: { comments: "no" } }), ["provider.workItems.comments must be a function"]);
});

test("pullFor is a change host tool and a work-item store may not carry it", () => {
  assert.deepEqual(checkProvider({ id: "host", changeHost: { pullFor: () => null } }), []);
  assert.deepEqual(checkProvider({ id: "store", workItems: { pullFor: () => null } }), ["provider.workItems.pullFor is not a known member"]);
  assert.deepEqual(checkProvider({ id: "host", changeHost: { pullFor: "no" } }), ["provider.changeHost.pullFor must be a function"]);
});

test("the fake provider reads a canned text through readText and stays a valid provider", async () => {
  const groups = [{ source: "pull request comments on c1", comments: [{ who: "dana", association: "member", writeAccess: true, text: "a comment body" }] }];
  const provider = createFakeProvider({ texts: { c1: groups } });
  assert.deepEqual(checkProvider(provider), []);
  assert.deepEqual(await capabilityOf(provider, "changeHost.readText")({ id: "c1" }), groups);
  assert.deepEqual(await provider.changeHost.readText("missing"), []);
  assert.equal(capabilityOf(createFakeProvider({ offers: { changeHost: false, workItems: true } }), "changeHost.readText"), undefined);
});

test("the tool list is frozen, repeats no method and names no change-host member", () => {
  assert.ok(Object.isFrozen(WORK_ITEM_TOOLS));
  assert.equal(new Set(WORK_ITEM_TOOLS).size, WORK_ITEM_TOOLS.length);
  assert.deepEqual(WORK_ITEM_TOOLS.filter((name) => WORK_ITEM_METHODS.includes(name)), []);
  assert.deepEqual(providerCapabilities({ workItems: { syncPlan: () => {} } }), new Set(["work-items"]));
});

const READ = golden("snapshot.json");
const answeredRead = { ref: { id: READ.id } };
const snapshots = { [READ.id]: READ };
runProviderContract("the fake provider with both stores", () => createFakeProvider({ patterns: ["gh pr merge"], snapshots }), answeredRead);
runProviderContract("the fake provider with a change host only", () => createFakeProvider({ offers: { changeHost: true, workItems: false }, snapshots }), answeredRead);
runProviderContract("the fake provider with nothing", () => createFakeProvider({ offers: { changeHost: false, workItems: false } }), answeredRead);

test("the upstream port has the seven methods and the fake stands in for it", async () => {
  const upstream = createFakeUpstream();
  assert.deepEqual(checkUpstream(upstream), []);
  assert.equal((await upstream.viewer()).kind, "human");
  assert.deepEqual(upstream.calls.map((call) => call.name), ["viewer"]);
  assert.match(checkUpstream({ viewer() {} }).join("\n"), /upstream\.repoPolicy must be a function/);
});

test("the adapters hold the measured facts: Codex keeps no working folder, and a FakeClient serves the facts of the client it is like", () => {
  const codex = createClientAdapter("codex");
  assert.deepEqual([codex.shellKeepsCwd, codex.payloadCwdFollows], [false, false]);
  assert.deepEqual([createClientAdapter("claude").shellKeepsCwd, createClientAdapter("claude").payloadCwdFollows], [true, true]);
  assert.deepEqual([createClientAdapter("omp").shellKeepsCwd, createClientAdapter("omp").payloadCwdFollows], [false, false]);
  const fake = createFakeClient({ like: "codex", denyForm: "json" });
  assert.deepEqual([fake.shellKeepsCwd, fake.payloadCwdFollows, fake.denyForm], [false, false, "json"]);
  assert.equal(createFakeClient({ like: "claude", shellKeepsCwd: false }).shellKeepsCwd, false);
  assert.ok(Object.isFrozen(CLIENT_FACTS.codex));
  assert.throws(() => createClientAdapter("vim"), /no measured facts/);
});

test("a client adapter needs every port member and a known deny form", () => {
  assert.deepEqual(checkClientAdapter(createClientAdapter("omp")), []);
  assert.deepEqual(checkClientAdapter(createFakeClient()), []);
  assert.match(checkClientAdapter({ ...createFakeClient(), denyForm: "shout" }).join("\n"), /denyForm must be one of exit2, json, none/);
  assert.match(checkClientAdapter({ id: "x" }).join("\n"), /adapter\.floors is missing/);
});
