import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { loadCopy } from "../../plugins/calmer/skills/calmer/scripts/core/init/copy.mjs";
import { LOCK_KEYS } from "../../plugins/calmer/skills/calmer/scripts/core/init/cards.mjs";
import { PACK_MAX_CHARS } from "../../plugins/calmer/skills/calmer/scripts/core/context/pack.mjs";
import { SCOPE_DEFAULTS } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes/scoped.mjs";
import { TIMING } from "../../plugins/calmer/skills/calmer/scripts/core/request/timing.mjs";
import { loadRegistry } from "../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { loadProfiles } from "../../plugins/calmer/skills/calmer/scripts/core/registry/profiles.mjs";
import { resolve } from "../../plugins/calmer/skills/calmer/scripts/core/registry/resolve.mjs";
import { checkRow, schemaOf } from "../../plugins/calmer/skills/calmer/scripts/core/registry/rows.mjs";
import { SKILL_DIR } from "./lib/world.mjs";

const { rows } = loadRegistry(join(SKILL_DIR, "assets/registry"));
const profiles = loadProfiles(join(SKILL_DIR, "assets/profiles"));
const ALL = ["change-host", "work-items"];
const facts = (profile) => ({ profile, capabilities: ALL, clients: [] });
const defaultOf = (key) => resolve([], rows, facts(profiles.get("branches-only")), key).value;
const copy = loadCopy(join(SKILL_DIR, "assets"));
const askedKeys = new Set([...copy.questions.values()].map((question) => question.key).filter((key) => key !== undefined));
const askedRows = new Set([...rows.values()].filter((row) => row.copy !== null).map((row) => row.id));

test("every shipped row is valid and its default satisfies its own type", () => {
  for (const row of rows.values()) {
    assert.deepEqual(checkRow(row, row.id), [], row.id);
    assert.deepEqual(schemaOf(row.type)(row.default), [], row.id);
  }
});

test("the five lock keys are rows with the answers ask, scoped and never, no always-allow, and start at ask", () => {
  for (const key of LOCK_KEYS) {
    const row = rows.get(key);
    assert.ok(row, key);
    assert.deepEqual(row.type, { enum: ["ask", "scoped", "never"] }, key);
    assert.equal(row.default, "ask", key);
    assert.deepEqual(row.layers, ["global", "org", "repo"], key);
    assert.equal(row.category, "permissions", key);
    assert.notDeepEqual(schemaOf(row.type)("always"), [], key);
    assert.equal(defaultOf(key), "ask", key);
  }
});

test("every permissions key with the lock answers is one of the five lock keys and defaults to ask, so a later one starts at ask", () => {
  const lockShaped = [...rows.values()].filter((row) => row.id.startsWith("permissions.") && JSON.stringify(row.type) === JSON.stringify({ enum: ["ask", "scoped", "never"] }));
  assert.deepEqual(lockShaped.map((row) => row.id).sort(), [...LOCK_KEYS].sort());
  assert.ok(lockShaped.every((row) => row.default === "ask"));
});

test("resolving a person's thread is a named key on every layer, defaults to bot threads only and is not on a card", () => {
  const row = rows.get("permissions.resolve_person_threads");
  assert.deepEqual([row.type, row.default, row.layers], ["boolean", false, ["global", "org", "repo"]]);
  assert.ok(!LOCK_KEYS.includes(row.id));
});

test("the registry holds no metrics key group", () => {
  assert.deepEqual([...rows.keys()].filter((id) => id.split(".")[0] === "metrics"), []);
});

test("work structure and task quality defaults of a user who answers nothing", () => {
  const expected = { profile: "branches-only", "tracker.kind": "none", "plan.epic_marker": "label", "plan.milestone": "never", "acceptance.form": "scenarios-commands", "readiness.mode": "warn", "issue_forms.generate": "no" };
  for (const [key, value] of Object.entries(expected)) assert.deepEqual(defaultOf(key), value, key);
});

test("pull request and review defaults of a user who answers nothing", () => {
  const expected = {
    "size.mode": "warn",
    "merge.style": "squash",
    "release.automatic": "off",
    "splitting.guide": "on",
    "naming.branch": { mode: "template" },
    "naming.title": { mode: "template" },
    "review.enabled": false,
    "review.draft_first": "wait",
    "review.per_person_cap": 5,
    "wip.review_queue": 5,
  };
  for (const [key, value] of Object.entries(expected)) assert.deepEqual(defaultOf(key), value, key);
});

test("permissions, transparency and worktrees defaults of a user who answers nothing", () => {
  const expected = { "permissions.write_fence": true, "permissions.resolve_person_threads": false, "disclosure.label": "hidden", "disclosure.trailer": "tool", "claim.mode": "warn", "worktrees.enabled": true, "worktrees.copy_list": [] };
  for (const [key, value] of Object.entries(expected)) assert.deepEqual(defaultOf(key), value, key);
  for (const key of LOCK_KEYS) assert.equal(defaultOf(key), "ask", key);
});

test("the default-only keys hold their built-in values and no question binds to one", () => {
  assert.deepEqual(defaultOf("review.round_cap"), { ci: 2, review: 3 });
  assert.deepEqual(defaultOf("review.timeout_min"), { bot: 15, check: 15 });
  assert.equal(defaultOf("review.severity_map").blocker, "top");
  assert.equal(defaultOf("review.severity_map").nit, "lower");
  for (const key of ["review.round_cap", "review.timeout_min", "review.severity_map"]) {
    assert.equal(rows.get(key).copy, null, key);
    assert.ok(!askedKeys.has(key) && !askedRows.has(key), key);
  }
});

test("the API budget, the context pack size and the bot login allowlist are default-only rows that equal the constants the code uses", () => {
  assert.deepEqual(defaultOf("request.api_budget"), { burst: TIMING.burst, sustained_s: TIMING.sustainedMs / 1000, spacing_s: TIMING.spacingMs / 1000 });
  assert.equal(defaultOf("context.pack_max_chars"), PACK_MAX_CHARS);
  assert.deepEqual(defaultOf("merge.bot_logins"), [...SCOPE_DEFAULTS.authors]);
  for (const key of ["request.api_budget", "context.pack_max_chars", "merge.bot_logins"]) {
    assert.equal(rows.get(key).copy, null, key);
    assert.deepEqual(rows.get(key).layers, ["global"], key);
    assert.ok(!askedKeys.has(key) && !askedRows.has(key), key);
  }
});

test("a repository whose profile reads no tracker still resolves every default, and a gated key is inert there with its default kept", () => {
  const branchesOnly = profiles.get("branches-only");
  const gated = resolve([], rows, { profile: branchesOnly, capabilities: [], clients: [] }, "review.enabled");
  assert.equal(gated.inert, true);
  assert.equal(gated.value, false);
  for (const row of rows.values()) {
    const found = resolve([], rows, facts(branchesOnly), row.id);
    assert.deepEqual(found.value, row.profile_derived && Object.hasOwn(branchesOnly.flags, row.id) ? branchesOnly.flags[row.id] : row.default, row.id);
  }
});

test("profile flags name only profile_derived rows and the one such row, worktrees.enabled, is true on every profile", () => {
  const derived = [...rows.values()].filter((row) => row.profile_derived).map((row) => row.id);
  assert.deepEqual(derived, ["worktrees.enabled"]);
  for (const profile of profiles.values()) {
    assert.ok(Object.keys(profile.flags).every((key) => derived.includes(key)), profile.id);
    assert.equal(resolve([], rows, facts(profile), "worktrees.enabled").value, true, profile.id);
  }
});

test("a profile flag on a profile_derived row wins over the row default and a flag on any other row is ignored", () => {
  const flagged = { ...profiles.get("flow"), flags: { "worktrees.enabled": false, "size.mode": "block" } };
  assert.equal(resolve([], rows, facts(flagged), "worktrees.enabled").value, false);
  assert.equal(resolve([], rows, facts(flagged), "size.mode").value, "warn");
});
