import assert from "node:assert/strict";
import { test } from "node:test";
import { decideLock } from "../../plugins/calmer/skills/calmer/scripts/core/authority/lock-matrix.mjs";
import { ACTIONS, REASON_MAX, TERMINAL_LINE } from "../../plugins/calmer/skills/calmer/scripts/core/authority/lock-reasons.mjs";

const pull = (extra = {}) => ({ kind: "pull-request", headBranch: "feat/x", headRepo: "a/b", baseRepo: "a/b", author: "me", viewer: "me", defaultBranch: "main", headSha: "0123456789abcdef", ...extra });
const botMerge = (extra = {}) => ({ pull: pull({ author: "dependabot[bot]", update: "patch", waitMet: true, checksSucceeded: 2, reviews: [{ login: "alice", state: "APPROVED" }], ...extra }), form: "calmer-merge" });
const ownStep = (extra = {}) => ({ pull: pull(extra), leasedBranch: "feat/x" });
const CLIENTS = [["claude", {}], ["claude", { mode: "default" }], ["codex", {}], ["omp", { hasUI: true }], ["omp", { hasUI: false }]];
const every = (fn) => Object.keys(ACTIONS).forEach(fn);

test("never denies every action on every client and names no part of a call", () => {
  every((action) => {
    for (const [client, cap] of CLIENTS) {
      const result = decideLock({ action, authority: "never", client, cap });
      assert.equal(result.decision, "deny", `${action} ${client}`);
      assert.ok(result.reason.startsWith(`lock-${action}: `));
      assert.ok(result.reason.includes(TERMINAL_LINE));
      assert.ok(result.reason.length <= REASON_MAX);
    }
  });
});

test("ask is Claude's native ask, OMP's confirm with a screen and a deny without one", () => {
  every((action) => {
    assert.equal(decideLock({ action, authority: "ask", client: "claude", cap: { mode: "default" } }).decision, "ask");
    assert.equal(decideLock({ action, authority: "ask", client: "claude" }).decision, "ask");
    assert.equal(decideLock({ action, authority: "ask", client: "omp", cap: { hasUI: true } }).decision, "ask");
    const noUi = decideLock({ action, authority: "ask", client: "omp", cap: { hasUI: false } });
    assert.equal(noUi.decision, "deny");
    assert.ok(noUi.reason.includes("run the same command yourself in a terminal") || noUi.reason.includes("Run the same command yourself in a terminal"));
  });
});

test("a Claude ask under bypassPermissions or acceptEdits is a deny with the terminal instruction, and Codex and OMP read no mode", () => {
  for (const mode of ["bypassPermissions", "acceptEdits"]) {
    const result = decideLock({ action: "commit", authority: "ask", client: "claude", cap: { mode } });
    assert.equal(result.decision, "deny");
    assert.match(result.reason, /Run the same command yourself in a terminal/);
  }
  for (const mode of ["default", "plan", undefined]) assert.equal(decideLock({ action: "commit", authority: "ask", client: "claude", cap: { mode } }).decision, "ask");
  assert.equal(decideLock({ action: "commit", authority: "ask", client: "omp", cap: { hasUI: true, mode: "bypassPermissions" } }).decision, "ask");
});

test("Codex turns every ask into a deny with the fixed sentence and a name from the closed list", () => {
  every((action) => {
    const result = decideLock({ action, authority: "ask", client: "codex", cap: { mode: "bypassPermissions" } });
    assert.equal(result.decision, "deny");
    assert.ok(result.reason.includes(`Calmer: ${ACTIONS[action].label} needs your yes. Codex cannot show a question here. Run the same command yourself in a terminal`), result.reason);
  });
  const commit = decideLock({ action: "commit", authority: "ask", client: "codex" });
  assert.match(commit.reason, /^lock-commit: Calmer: commit needs your yes\./);
});

test("scoped commit holds only on a non-default branch of the leased worktree", () => {
  const scoped = (facts, client = "claude") => decideLock({ action: "commit", authority: "scoped", scopeFacts: facts, client });
  assert.equal(scoped({ leased: true, branchIsDefault: false }).decision, "allow");
  assert.equal(scoped({ leased: true, branchIsDefault: true }).decision, "ask");
  assert.equal(scoped({ leased: false, branchIsDefault: false }).decision, "ask");
  assert.equal(scoped({ leased: true, branchIsDefault: null }).decision, "ask");
  assert.equal(scoped(null).decision, "ask");
  assert.equal(scoped({ leased: true, branchIsDefault: true }, "codex").decision, "deny");
});

test("scoped push needs a resolved destination that is the leased branch, with no delete, in a leased work copy", () => {
  const facts = (destination = {}, extra = {}) => ({ destination: { resolved: true, isDefault: false, names: ["feat/x"], deletes: false, remoteIsOwn: true, ...destination }, leasedBranch: "feat/x", leased: true, ...extra });
  const scoped = (scopeFacts) => decideLock({ action: "push", authority: "scoped", scopeFacts, client: "claude" });
  const written = (change) => JSON.stringify(change, (_key, value) => (value === undefined ? "undefined" : value));
  assert.equal(scoped(facts()).decision, "allow");
  assert.equal(scoped(facts({ names: ["feat/x", "feat/x"] })).decision, "allow");
  for (const change of [{ isDefault: true }, { resolved: false }, { names: ["feat/y"] }, { names: ["feat/x", "feat/y"] }, { names: [] }, { names: undefined }, { deletes: true }, { deletes: undefined }, { remoteIsOwn: false }, { remoteIsOwn: undefined }, { remoteIsOwn: null }, { remoteIsOwn: "origin" }]) assert.equal(scoped(facts(change)).decision, "ask", written(change));
  for (const extra of [{ leasedBranch: null }, { leasedBranch: "feat/y" }, { leased: false }, { leased: undefined }]) assert.equal(scoped(facts({}, extra)).decision, "ask", written(extra));
  assert.equal(scoped({ destination: undefined }).decision, "ask");
  assert.equal(scoped(null).decision, "ask");
});

test("scoped merge needs a bot, a patch or minor update, the wait, a green check and one command per judged sha", () => {
  const merge = (facts, action = "merge", client = "claude") => decideLock({ action, authority: "scoped", scopeFacts: facts, client });
  const allowed = merge(botMerge());
  assert.equal(allowed.decision, "allow");
  assert.match(allowed.reason, /0123456/);
  assert.match(allowed.reason, /2 required checks succeeded/);
  assert.match(allowed.reason, /alice APPROVED/);
  assert.equal(merge(botMerge(), "auto-merge").decision, "allow");
  assert.equal(merge({ ...botMerge({ update: "minor" }) }).decision, "allow");
  assert.equal(merge(botMerge({ author: "renovate[bot]" })).decision, "allow");
  for (const change of [{ author: "someone" }, { update: "major" }, { update: null }, { waitMet: false }, { checksSucceeded: 0 }, { kind: "unreadable" }]) assert.equal(merge(botMerge(change)).decision, "ask", JSON.stringify(change));
  assert.equal(merge({ ...botMerge(), form: "gh-pr-merge", matchHead: "0123456789abcdef" }).decision, "allow");
  for (const form of [{ form: "gh-pr-merge", matchHead: null }, { form: "gh-pr-merge", matchHead: "ffff" }, { form: "other" }]) assert.equal(merge({ ...botMerge(), ...form }).decision, "ask", JSON.stringify(form));
  for (const action of ["merge", "auto-merge"]) assert.equal(merge({ ...botMerge(), form: "gh-pr-merge", matchHead: "0123456789abcdef", bypass: true }, action).decision, "ask", action);
  assert.equal(merge(null).decision, "ask");
  assert.equal(merge(botMerge({ author: "someone" }), "merge", "codex").decision, "deny");
});

test("scoped pull request steps stay on the leased branch, in the base repository, by the authenticated login", () => {
  const step = (facts, action = "pr-edit") => decideLock({ action, authority: "scoped", scopeFacts: facts, client: "claude" });
  for (const action of Object.keys(ACTIONS).filter((name) => (name.startsWith("pr-") && name !== "pr-create") || name === "update-branch")) assert.equal(step(ownStep(), action).decision, "allow", action);
  assert.equal(step(ownStep(), "pr-create").decision, "ask");
  for (const change of [{ headRepo: "fork/b" }, { author: "other" }, { headBranch: "feat/y" }, { headBranch: "main" }, { kind: "unreadable" }, { kind: "issue" }]) {
    const facts = ownStep(change);
    if (change.headBranch === "main") facts.leasedBranch = "main";
    assert.equal(step(facts).decision, "ask", JSON.stringify(change));
  }
  assert.equal(step({ pull: pull(), leasedBranch: null }).decision, "ask");
  assert.equal(step(null).decision, "ask");
});

test("scoped pr-create holds on the head of the call and not on a pull request that does not exist yet", () => {
  const git = { leased: true, branch: "feat/x", defaultBranch: "main", detached: false };
  const create = (change = {}, leasedBranch = "feat/x") => decideLock({ action: "pr-create", authority: "scoped", scopeFacts: { create: { head: null, foreign: false, git, ...change }, leasedBranch }, client: "claude" }).decision;
  assert.equal(create(), "allow");
  assert.equal(create({ head: "feat/x" }), "allow");
  for (const change of [{ head: "other" }, { foreign: true }, { git: { ...git, leased: false } }, { git: { ...git, branch: "feat/y" } }, { git: { ...git, defaultBranch: null } }, { git: null }]) assert.equal(create(change), "ask", JSON.stringify(change));
  assert.equal(create({ git: { ...git, branch: "main" } }, "main"), "ask");
  assert.equal(create({}, null), "ask");
});

test("an unknown action or authority value is an error and not a decision", () => {
  assert.throws(() => decideLock({ action: "deploy", authority: "ask", client: "claude" }), /unknown lock action/);
  assert.throws(() => decideLock({ action: "commit", authority: "allow", client: "claude" }), /unknown authority/);
  assert.throws(() => decideLock({ action: "commit", authority: "ask", client: "cursor" }), /unknown client/);
});

test("every fixed sentence fits the cap", () => {
  every((action) => {
    for (const authority of ["ask", "never"]) for (const [client, cap] of CLIENTS) assert.ok(decideLock({ action, authority, client, cap }).reason.length <= REASON_MAX);
  });
});
