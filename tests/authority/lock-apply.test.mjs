import assert from "node:assert/strict";
import { test } from "node:test";
import { PREVIEW_TTL_MS, buildPreview } from "../../plugins/calmer/skills/calmer/scripts/core/preview.mjs";
import { GATE_REASON, gatePreview } from "../../plugins/calmer/skills/calmer/scripts/core/authority/preview-gate.mjs";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-lock.mjs";
import { contextOf, decisionOf, findingsOf, withPermissions } from "./lib/decide-kit.mjs";
import { SEND_STORED_FIELDS } from "./lib/preview-kit.mjs";

const T0 = Date.parse("2026-12-01T10:00:00.000Z");
const REPO = "github.com/o/r";
const SESSION = "sess-1";
const HOME = "/home/golden/.calmer";
const identity = (text) => text;
const keep = (home) => home;
const OWN = { kind: "pull-request", headBranch: "feat/x", headRepo: "o/r", baseRepo: "o/r", author: "me", viewer: "me", defaultBranch: "main", headSha: "abc1234def5678" };
const ROUND = { repo: REPO, pull: 7, headSha: "a".repeat(40), threads: [{ id: "T1", state: "unresolved" }], replies: ["Fixed in abc1234", "Not changed: the line is correct"], reviewers: ["reviewer[bot]"], failedRuns: ["101"], steps: ["reply T1", "resolve T2", "re-request reviewer[bot]"] };
const SPECS = {
  "pr-round": { touches: [{ type: "remote", ref: "reply to thread T1" }], extra: ROUND },
  "contribute-send": { touches: [{ type: "remote", ref: "push calmer-fix/x" }], extra: { ...SEND_STORED_FIELDS, title: "Fix a typo", body: "One word.", commits: ["abc1234 fix a typo"], diffStat: "1 file changed", redaction: { masked: 0 }, writes: ["push calmer-fix/x"] } },
  cleanup: { touches: [{ type: "path", ref: `${HOME}/worktrees/github.com/o/r/fix/1` }], extra: { branches: ["fix/1"] } },
  "config-change": { touches: [{ type: "config", ref: "permissions.merge", from: "ask", to: "scoped" }], extra: {} },
};
const COMMANDS = { "pr-round": (id) => `calmer pr round 7 --apply ${id}`, "contribute-send": (id) => `calmer contribute send --apply ${id}`, cleanup: (id) => `calmer cleanup --apply ${id}`, "config-change": (id) => `calmer config set permissions.merge scoped --apply ${id}` };

const make = (kind, patch = {}, overrides = {}) => buildPreview({ kind, repo: REPO, session: SESSION, home: HOME, now: T0, mask: identity, resolveHome: keep, touches: SPECS[kind].touches, extra: { ...SPECS[kind].extra, ...patch }, ...overrides });
const gateOf = (preview, extra = {}, limits = {}) => (id) => gatePreview({ id, readPreview: () => preview, mask: identity, now: T0 + 1000, repo: REPO, session: SESSION, home: HOME, resolveHome: keep, limits, ...extra });
const judge = async (kind, context, preview) => {
  const stored = preview ?? (await make(kind));
  const found = await findingsOf(rows, COMMANDS[kind](stored.id), contextOf({ previewGate: gateOf(stored), ...context }));
  return { found, preview: stored };
};

test("a round apply asks with the stored question on Claude and OMP, and the question shows every reply", async () => {
  const { found, preview } = await judge("pr-round", {});
  assert.equal(decisionOf(found), "ask");
  assert.equal(found[0].rule, "lock-pr-round");
  assert.ok(ROUND.replies.every((reply) => found[0].reason.includes(reply)));
  assert.match(found[0].reason, new RegExp(`Preview ${preview.id}, fingerprint `));
  assert.equal(decisionOf((await judge("pr-round", { client: "omp", cap: { hasUI: true } }, preview)).found), "ask");
  assert.equal(decisionOf((await judge("pr-round", { client: "omp", cap: { hasUI: false } }, preview)).found), "deny");
});

test("a round apply on Codex is a deny that names the Calmer command with its id and echoes nothing else", async () => {
  const { found, preview } = await judge("pr-round", { client: "codex" });
  assert.equal(decisionOf(found), "deny");
  assert.match(found[0].reason, /^lock-pr-round: Calmer: send a review round needs your yes\. Codex cannot show a question here\. Run `calmer pr round 7 --apply [0-9a-f]{16}` yourself in a terminal\.$/);
  assert.ok(found[0].reason.includes(preview.id));
  assert.ok(!ROUND.replies.some((reply) => found[0].reason.includes(reply)));
});

test("a round apply follows the pull request lock: never denies, scoped on the own pull request allows, no lock allows", async () => {
  assert.equal(decisionOf((await judge("pr-round", { permissions: { pr: "never" } })).found), "deny");
  assert.equal(decisionOf((await judge("pr-round", { permissions: { pr: "scoped" }, scopeFacts: () => OWN })).found), "allow");
  assert.equal(decisionOf((await judge("pr-round", { permissions: { pr: "scoped" }, scopeFacts: () => ({ ...OWN, headRepo: "fork/r" }) })).found), "ask");
  assert.equal(decisionOf((await judge("pr-round", { setUp: false, permissions: {} })).found), "allow");
});

test("cleanup, contribution send and an authority change always ask, with all five keys scoped, and Codex denies with the terminal instruction", async () => {
  for (const kind of ["cleanup", "contribute-send", "config-change"]) {
    const scoped = { permissions: withPermissions("scoped"), scopeFacts: () => OWN };
    const stored = await make(kind);
    const claude = await judge(kind, scoped, stored);
    assert.equal(decisionOf(claude.found), "ask", kind);
    assert.equal(claude.found[0].authorityChange, kind === "config-change", kind);
    const codex = await judge(kind, { ...scoped, client: "codex" }, stored);
    assert.equal(decisionOf(codex.found), "deny", kind);
    assert.ok(codex.found[0].reason.includes("Codex cannot show a question here"), kind);
    assert.ok(codex.found[0].reason.includes(`Run \`${COMMANDS[kind](stored.id).replace(/ permissions\.merge scoped/, " permissions.merge scoped")}\` yourself in a terminal`), codex.found[0].reason);
    assert.equal(decisionOf((await judge(kind, { ...scoped, setUp: false, permissions: {} }, stored)).found), "ask", kind);
    assert.equal(decisionOf((await judge(kind, { ...scoped, client: "claude", cap: { mode: "bypassPermissions" } }, stored)).found), "deny", kind);
  }
});

test("an apply that the client cannot show as a question comes from an ask, and an apply that the gate refuses does not", async () => {
  for (const kind of Object.keys(SPECS)) {
    const stored = await make(kind);
    const codex = await judge(kind, { client: "codex" }, stored);
    assert.equal(codex.found[0].decision, "deny", kind);
    assert.equal(codex.found[0].fromAsk, true, kind);
    const claude = await judge(kind, {}, stored);
    assert.equal(claude.found[0].decision, "ask", kind);
    assert.equal("fromAsk" in claude.found[0], false, kind);
  }
  const refused = await findingsOf(rows, COMMANDS["pr-round"]("0123456789abcdef"), contextOf({ client: "codex", previewGate: gateOf(null, {}) }));
  assert.equal(refused[0].decision, "deny");
  assert.equal("fromAsk" in refused[0], false);
});

test("the ask of an authority change lists the keys with their old and new values", async () => {
  const { found } = await judge("config-change", {});
  assert.match(found[0].reason, /permissions\.merge: ask → scoped/);
});

test("the ask of a cleanup lists each path and branch", async () => {
  const { found } = await judge("cleanup", {});
  assert.match(found[0].reason, /worktrees\/github\.com\/o\/r\/fix\/1/);
  assert.match(found[0].reason, /fix\/1/);
});

test("every way a stored preview can be wrong is a deny with the reason of the gate and no question", async () => {
  const stored = await make("pr-round");
  const run = async (gate) => findingsOf(rows, COMMANDS["pr-round"](stored.id), contextOf({ previewGate: gate }));
  const cases = {
    missing: gateOf(null, {}),
    expired: gateOf(stored, { now: T0 + PREVIEW_TTL_MS + 1 }),
    repo: gateOf(stored, { repo: "github.com/other/r" }),
    session: gateOf(stored, { session: "sess-2" }),
    home: gateOf(stored, { home: "/home/other/.calmer" }),
    masker: gateOf(stored, { mask: () => "changed" }),
  };
  for (const [name, gate] of Object.entries(cases)) {
    const found = await run(gate);
    assert.equal(decisionOf(found), "deny", name);
    assert.equal(found[0].reason, GATE_REASON, name);
    assert.equal(found[0].rule, "preview-gate", name);
  }
});

test("a preview that is too long for one question is a deny on every client with the stored path", async () => {
  const stored = await make("contribute-send", { body: "x".repeat(500) });
  for (const client of ["claude", "codex", "omp"]) {
    const found = await findingsOf(rows, COMMANDS["contribute-send"](stored.id), contextOf({ client, cap: { hasUI: true }, previewGate: gateOf(stored, {}, { textMax: 100 }) }));
    assert.equal(decisionOf(found), "deny", client);
    assert.equal(found[0].rule, "preview-too-long", client);
    assert.match(found[0].reason, new RegExp(`previews/${stored.id}\\.json`));
  }
});

test("an apply with no readable id is a deny with the reason of the gate, and the gate is never asked", async () => {
  let asked = 0;
  const gate = () => { asked += 1; return null; };
  for (const text of ["calmer pr round 7 --apply", "calmer pr round 7 --apply $ID", "calmer cleanup --apply \"$ID\"", "calmer cleanup --apply ''"]) {
    const found = await findingsOf(rows, text, contextOf({ previewGate: gate }));
    assert.equal(decisionOf(found), "deny", text);
    assert.equal(found[0].reason, GATE_REASON, text);
  }
  assert.equal(asked, 0);
});

test("a call without an apply never reads a preview, and an apply with no gate configured is an error", async () => {
  let asked = 0;
  const gate = () => { asked += 1; return null; };
  for (const text of ["calmer pr round 7", "calmer cleanup", "calmer status", "git status"]) assert.deepEqual(await findingsOf(rows, text, contextOf({ previewGate: gate, permissions: {} })), [], text);
  assert.equal(asked, 0);
  await assert.rejects(findingsOf(rows, "calmer cleanup --apply abc", contextOf()), /previewGate is required/);
});

test("a renamed copy of calmer is gated too", async () => {
  const stored = await make("cleanup");
  const found = await findingsOf(rows, `./c cleanup --apply ${stored.id}`, contextOf({ previewGate: gateOf(stored) }));
  assert.equal(decisionOf(found), "ask");
});
