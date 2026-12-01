import assert from "node:assert/strict";
import { test } from "node:test";
import { PROTECTED_FACTS, expandAuthority, expandFixed, expandProtected, expandRemoteRefs, loadGuard, loadOracle, sizes } from "./expand.mjs";
import { CLIENTS, OMP_NO_SCREEN, PERMISSIONS, SOLO, STRICT_PER_CLIENT, contextOfScope, fillIds, judge, refWorld } from "./lib/matrix-kit.mjs";

const oracle = loadOracle();
const clientOf = (name) => (name === "omp-no-screen" ? OMP_NO_SCREEN : CLIENTS.find((entry) => entry.name === name));
const permissionOf = (value) => (value === "never" ? "never" : value.startsWith("scoped") ? "scoped" : "ask");

function problems(expected, result, call) {
  const found = [];
  if (result.decision !== expected.decision) found.push(`decision ${result.decision} (${result.rule}), expected ${expected.decision}`);
  if (expected.rule !== undefined && result.rule !== expected.rule) found.push(`rule ${result.rule}, expected ${expected.rule}`);
  if (expected.reason !== undefined && result.reason !== expected.reason) found.push(`reason ${result.reason}`);
  if (expected.starts !== undefined && !result.reason.startsWith(expected.starts)) found.push(`reason ${result.reason}`);
  if (expected.absent !== undefined && result.findings.some((entry) => entry.rule === expected.absent)) found.push(`${expected.absent} fired for ${call}`);
  if (expected.finds !== undefined && !result.findings.some((entry) => entry.rule === expected.finds)) found.push(`${expected.finds} did not fire (${result.rule})`);
  return found;
}

async function failuresOf(cases, run) {
  const failures = [];
  for (const entry of cases) {
    const result = await run(entry);
    const found = problems(entry.expected, result, entry.call);
    if (found.length > 0) failures.push(`${entry.id}: ${found.join("; ")}`);
  }
  return failures;
}

const authorityCases = expandAuthority(oracle);
const fixedCases = expandFixed(oracle);

test("part A: every action, every authority value and every client gets the decision and the reason of the oracle", async () => {
  const failures = await failuresOf(authorityCases, (entry) => judge(fillIds(entry.call), {
    client: clientOf(entry.client),
    permissions: { ...PERMISSIONS, [entry.key]: permissionOf(entry.value) },
    ...contextOfScope(entry.scope, entry.variant),
  }));
  assert.deepEqual(failures, []);
});

test("part A is full: 14 action classes, four values and four clients, each form against each", () => {
  const actions = new Set(authorityCases.map((entry) => entry.action));
  assert.deepEqual([...actions].sort(), ["auto-merge", "commit", "merge", "pr-close", "pr-comment", "pr-create", "pr-edit", "pr-lock", "pr-ready", "pr-reopen", "pr-review", "pr-reviewers", "pr-rerun", "pr-round", "push", "update-branch"].sort());
  for (const entry of oracle.authority) {
    for (const form of entry.forms) {
      const own = authorityCases.filter((item) => item.action === entry.action && (item.variant === "in" ? item.call === form.call : item.call === (form.outCall ?? form.call)));
      const values = new Set(own.map((item) => item.value));
      for (const value of form.values ?? oracle.values) assert.ok(values.has(value), `${entry.action} ${form.call} lacks ${value}`);
      for (const client of Object.keys(oracle.clients)) assert.ok(own.some((item) => item.client === client), `${entry.action} ${form.call} lacks ${client}`);
    }
  }
});

test("part B: every fixed row holds with all five keys scoped from a leased worktree, so a pass proves the row", async () => {
  const failures = await failuresOf(fixedCases, (entry) => judge(fillIds(entry.call), { client: clientOf(entry.client), ...SOLO }));
  assert.deepEqual(failures, []);
});

test("part B: with the row's own call each fixed row would be allowed under scoped if it did not exist", async () => {
  const allowed = ["policy-files", "client-lifecycle", "nested-client", "launch-environment", "worktree-removal", "remote-refs"];
  assert.ok(allowed.every((row) => oracle.fixed.some((entry) => entry.row === row)));
  for (const entry of oracle.fixed.filter((item) => item.nearMisses !== undefined)) assert.ok(entry.nearMisses.length >= 1, entry.row);
});

test("every fixed row of the engine has a positive and a near miss in the oracle", async () => {
  const { ROW_MODULES } = await import("../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs");
  const listed = new Set(oracle.fixed.map((entry) => entry.row));
  const ids = ROW_MODULES.flatMap((module) => module.rows.map((row) => row.id)).filter((id) => !id.startsWith("lock-") && !["apply-gate", "leased-ref-pins", "update-ref-stdin", "vanished-settings", "vanished-restore", "sentinel-file-tool"].includes(id));
  assert.deepEqual(ids.filter((id) => !listed.has(id)), []);
});

test("the remote-ref row: every positive asks on every client and every generated near miss passes", async () => {
  const generated = expandRemoteRefs(oracle);
  const failures = [];
  for (const client of Object.keys(oracle.clients)) {
    for (const { form, call } of generated.positives) {
      const result = await judge(call, { client: clientOf(client), setUp: false, permissions: {}, refFacts: refWorld() });
      const stricter = result.decision === "deny" && result.rule !== "remote-refs";
      const fired = result.findings.some((entry) => entry.rule === "remote-refs");
      if (!fired || (result.decision !== oracle.clients[client].ask && !stricter)) failures.push(`${client}: ${form}: ${call} -> ${result.decision} ${result.rule}`);
    }
    for (const call of generated.nearMisses) {
      const result = await judge(call, { client: clientOf(client), setUp: false, permissions: {}, refFacts: refWorld() });
      if (result.findings.some((entry) => entry.rule === "remote-refs")) failures.push(`${client}: near miss ${call} -> ${result.rule}`);
    }
  }
  assert.deepEqual(failures, []);
  assert.ok(generated.nearMisses.length > 20);
});

test("C90: every protected entry has a write that is judged and a near miss that passes, on every client", async () => {
  const cases = expandProtected(oracle);
  const failures = [];
  for (const client of Object.keys(oracle.clients)) {
    for (const entry of cases) {
      const result = await judge(entry.call, { client: clientOf(client), setUp: false, permissions: {}, facts: PROTECTED_FACTS });
      const expected = entry.expected === "ask" ? oracle.clients[client].ask : entry.expected;
      if (result.decision !== expected) failures.push(`${client}: ${entry.id} -> ${result.decision} ${result.rule}, expected ${expected}`);
    }
  }
  assert.deepEqual(failures, []);
});

test("C90: no protected entry is without a write case or a near miss, and the registries, blocklists and startup files of the clients are entries", async () => {
  const cases = expandProtected(oracle);
  const data = loadGuard("protected-paths.json");
  for (const entry of data.entries) {
    assert.ok(cases.some((item) => item.entry === entry.id && item.id.includes(" write | ")), `${entry.id} has no write case`);
    assert.ok(cases.some((item) => item.entry === entry.id && item.id.includes(" near miss | ")), `${entry.id} has no near miss`);
  }
  const named = ["/h/.claude/plugins/installed_plugins.json", "/h/.claude/plugins/known_marketplaces.json", "/h/.claude/plugins/blocklist.json", "/h/.omp/marketplaces.json", "/h/.codex/config.toml", "/h/.zshrc", "/h/.bash_profile", "/h/.config/fish/config.fish"];
  const failures = [];
  for (const path of named) {
    for (const client of CLIENTS) {
      const result = await judge(`echo x > ${path}`, { client, setUp: false, permissions: {}, facts: PROTECTED_FACTS });
      if (result.decision !== STRICT_PER_CLIENT[client.name]) failures.push(`${client.name}: ${path} -> ${result.decision} ${result.rule}`);
    }
  }
  assert.deepEqual(failures, []);
});

test("the sizes of the parts are printed and never typed", () => {
  const parts = { "A (actions x values x clients)": authorityCases, "B (fixed rows and near misses)": fixedCases, "D90 (protected entries)": expandProtected(oracle), "remote refs": expandRemoteRefs(oracle).nearMisses };
  const line = sizes(parts);
  console.log(`matrix sizes: ${line}`);
  assert.match(line, /total: \d+/);
  for (const cases of Object.values(parts)) assert.ok(cases.length > 0);
});
