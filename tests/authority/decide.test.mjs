import assert from "node:assert/strict";
import { test } from "node:test";
import { createDecider } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide-engine.mjs";
import * as lock from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-lock.mjs";
import { contextOf, withPermissions } from "./lib/decide-kit.mjs";

const stub = (id, result) => ({ rows: [{ id, match: result }] });
const always = (decision, rule = "stub", reason = `${rule}: ${decision}`, extra = {}) => stub(rule, () => ({ decision, rule, reason, ...extra }));
const decider = (...modules) => createDecider(modules);
const decideOf = (modules = [lock]) => createDecider(modules);
const CLOSING = "If you really want it, run the same command yourself in a terminal.";

test("no finding is an allow with no rule, no reason and no findings", async () => {
  assert.deepEqual(await decider(stub("none", () => null))("ls", contextOf()), { decision: "allow", reason: "", rule: null, findings: [] });
});

test("findings merge by severity, the first of the strictest names the result and every match is listed with its unit", async () => {
  const result = await decider(always("allow", "a"), always("ask", "b"), always("deny", "c"), always("deny", "d"), always("ask", "e"))("ls", contextOf());
  assert.equal(result.decision, "deny");
  assert.equal(result.rule, "c");
  assert.equal(result.reason, `c: deny. ${CLOSING}`);
  assert.deepEqual(result.findings.map((entry) => [entry.rule, entry.decision, entry.unit]), [["a", "allow", 0], ["b", "ask", 0], ["c", "deny", 0], ["d", "deny", 0], ["e", "ask", 0]]);
});

test("a scoped allow keeps the evidence of its row as the reason", async () => {
  const result = await decider(always("allow", "lock-merge", "lock-merge: allowed by scope: head abc1234"))("ls", contextOf());
  assert.equal(result.decision, "allow");
  assert.equal(result.reason, "lock-merge: allowed by scope: head abc1234");
});

test("a row that throws is a deny and the other rows still run", async () => {
  const seen = [];
  const broken = stub("broken", () => { throw new Error("boom"); });
  const after = stub("after", () => { seen.push("after"); return null; });
  const result = await decider(broken, after)("ls", contextOf());
  assert.equal(result.decision, "deny");
  assert.equal(result.rule, "decide-error");
  assert.ok(!result.reason.includes("boom"));
  assert.deepEqual(seen, ["after"]);
});

test("a row id that two modules share is refused when the decider is built", () => {
  assert.throws(() => createDecider([always("allow", "same"), always("deny", "same")]), /listed twice/);
  assert.throws(() => createDecider([{ rows: [{ id: "x" }] }]), /has no match/);
  assert.throws(() => createDecider([{}]), /exports no rows/);
});

test("an ask that no row mapped is mapped once by the client, and a mapped one is left alone", async () => {
  const asked = always("ask", "fixed-row", "fixed-row: Do it? Why. Continue?", { action: "change a policy file" });
  const claude = await decider(asked)("ls", contextOf({ client: "claude", cap: { mode: "default" } }));
  assert.equal(claude.decision, "ask");
  const bypass = await decider(asked)("ls", contextOf({ client: "claude", cap: { mode: "bypassPermissions" } }));
  assert.equal(bypass.decision, "deny");
  assert.match(bypass.reason, /^fixed-row: Calmer: change a policy file needs your yes\. Claude is set to run without questions/);
  const codex = await decider(asked)("ls", contextOf({ client: "codex" }));
  assert.equal(codex.decision, "deny");
  assert.equal(codex.reason, "fixed-row: Calmer: change a policy file needs your yes. Codex cannot show a question here. Run the same command yourself in a terminal.");
  const noUi = await decider(asked)("ls", contextOf({ client: "omp", cap: { hasUI: false } }));
  assert.equal(noUi.decision, "deny");
  const own = always("ask", "own", "own: question", { codexReason: "own: written for Codex" });
  assert.equal((await decider(own)("ls", contextOf({ client: "codex" }))).reason, `own: written for Codex. ${CLOSING}`);
  const mapped = always("ask", "done", "done: already mapped", { mapped: true });
  assert.equal((await decider(mapped)("ls", contextOf({ client: "codex" }))).decision, "ask");
  const unnamed = always("ask", "unnamed");
  assert.match((await decider(unnamed)("ls", contextOf({ client: "codex" }))).reason, /Calmer: do this needs your yes/);
});

test("a Calmer command with an id is the only command that a Codex reason names", async () => {
  const asked = always("ask", "round", "round: q", { action: "send a review round", command: "calmer pr round 7 --apply 0123456789abcdef" });
  const codex = await decider(asked)("ls", contextOf({ client: "codex" }));
  assert.match(codex.reason, /Run `calmer pr round 7 --apply 0123456789abcdef` yourself in a terminal\.$/);
});

test("the rows receive the unit list and a classifier that names the lock keys and the protected path of a unit", async () => {
  const seen = [];
  const spy = stub("spy", async (unit, context) => { seen.push({ units: context.units.length, id: unit.id, ...(await context.classify(unit)) }); return null; });
  const protectedVerdict = () => ({ hits: [{ rule: "policy-files", decision: "ask", reason: "policy-files: q", unit: 1 }], exempt: false });
  await decider(spy)("bash -c 'ls'", contextOf({ protectedVerdict }));
  assert.deepEqual(seen.map((entry) => [entry.units, entry.id, entry.protectedPath]), [[2, 0, false], [2, 1, true]]);
  const single = [];
  const record = stub("record", async (unit, context) => { single.push(await context.classify(unit)); return null; });
  await decider(record)("git commit -m x", contextOf());
  await decider(record)("gh pr merge 5", contextOf());
  await decider(record)("npm run merge", contextOf({ markers: ["openspec/pin.json"] }));
  await decider(record)("git push origin feature", contextOf());
  await decider(record)("ls", contextOf());
  assert.deepEqual(single.map((entry) => entry.locks), [["commit"], ["merge"], ["merge"], ["push"], []]);
  assert.ok(single.every((entry) => entry.protectedPath === false));
});

test("the protected verdict is one more input: its hits are findings, sync or async, and a hit marks the unit as protected", async () => {
  const classified = [];
  const probe = stub("probe", async (unit, context) => { classified.push((await context.classify(unit)).protectedPath); return null; });
  const hit = { rule: "policy-files", decision: "ask", reason: "policy-files: Edit a policy file? Why. Continue?", unit: 0, action: "change a policy file" };
  for (const protectedVerdict of [() => ({ hits: [hit], exempt: false }), async () => ({ hits: [hit], exempt: false })]) {
    const result = await decider(probe)("cat x", contextOf({ protectedVerdict }));
    assert.equal(result.decision, "ask");
    assert.equal(result.rule, "policy-files");
  }
  assert.deepEqual(classified, [true, true]);
  const codex = await decider()("cat x", contextOf({ client: "codex", protectedVerdict: () => ({ hits: [hit], exempt: false }) }));
  assert.equal(codex.decision, "deny");
  const none = await decider()("cat x", contextOf({ protectedVerdict: () => ({ hits: [], exempt: false }) }));
  assert.equal(none.decision, "allow");
  const failing = await decider()("cat x", contextOf({ protectedVerdict: () => { throw new Error("no data"); } }));
  assert.equal(failing.decision, "deny");
  assert.equal(failing.rule, "decide-error");
});

test("a file tool call is a unit with its tool and path for the rows and the protected verdict, and never a shell call", async () => {
  const units = [];
  const spy = stub("spy", (unit) => { units.push({ kind: unit.kind, tool: unit.tool, path: unit.path, call: unit.call }); return null; });
  const protectedVerdict = (call) => ({ hits: call.path === "/home/x/.calmer/state/switch.json" ? [{ rule: "sentinel-file-tool", decision: "deny", reason: "sentinel-file-tool: blocked", unit: 0 }] : [], exempt: false, exemptUnits: [] });
  const denied = await decider(spy)({ tool: "Edit", path: "/home/x/.calmer/state/switch.json" }, contextOf({ protectedVerdict }));
  assert.equal(denied.decision, "deny");
  assert.equal(denied.rule, "sentinel-file-tool");
  assert.equal((await decider(spy)({ tool: "Write", path: "/tmp/a" }, contextOf({ protectedVerdict }))).decision, "allow");
  assert.deepEqual(units, [{ kind: "file-tool", tool: "Edit", path: "/home/x/.calmer/state/switch.json", call: null }, { kind: "file-tool", tool: "Write", path: "/tmp/a", call: null }]);
  const rowDeny = stub("file-row", (unit) => (unit.tool === "apply_patch" ? { decision: "deny", rule: "file-row", reason: "file-row: blocked" } : null));
  assert.equal((await decider(rowDeny)({ tool: "apply_patch", path: "/tmp/b" }, contextOf())).rule, "file-row");
  assert.equal((await decider(rowDeny)({ tool: "Edit", path: "/tmp/b" }, contextOf())).decision, "allow");
});

test("the lock rows pass a file tool unit and a file tool call is never asked about a lock", async () => {
  for (const tool of ["Edit", "Write", "MultiEdit", "NotebookEdit", "apply_patch", "edit", "write"]) {
    const result = await decideOf()({ tool, path: "/work/repo/a.txt" }, contextOf({ permissions: withPermissions("never") }));
    assert.equal(result.decision, "allow", tool);
  }
});

test("units that the protected verdict lists as exempt are skipped by every rule and every unresolved entry", async () => {
  const seen = [];
  const spy = stub("spy", (unit) => { seen.push(unit.id); return unit.id === 1 ? { decision: "deny", rule: "spy", reason: "spy: blocked" } : null; });
  const exempt = (units) => () => ({ hits: [], exempt: units.length > 0, exemptUnits: units });
  assert.equal((await decider(spy)("bash -c 'ls'", contextOf({ protectedVerdict: exempt([]) }))).decision, "deny");
  seen.length = 0;
  const skipped = await decider(spy)("bash -c 'ls'", contextOf({ protectedVerdict: exempt([1]) }));
  assert.equal(skipped.decision, "allow");
  assert.deepEqual(seen, [0]);
  const ports = { cwd: "/work/repo", readGitAliases: () => "", readGhAliases: () => "", readScript: () => ({ kind: "unreadable" }) };
  const carrier = await decideOf()("bash ./calmer.mjs", contextOf({ ports, protectedVerdict: exempt([]) }));
  assert.equal(carrier.decision, "ask");
  const unitOfCarrier = carrier.findings.find((entry) => entry.rule === "unresolved-carrier").unit;
  const quiet = await decideOf()("bash ./calmer.mjs", contextOf({ ports, protectedVerdict: exempt([unitOfCarrier]) }));
  assert.equal(quiet.decision, "allow");
});

test("a deny reason ends with the closing line, a long reason is cut in the middle at 400 characters and keeps both ends", async () => {
  const plain = await decider(always("deny", "short", "short: blocked."))("ls", contextOf());
  assert.equal(plain.reason, `short: blocked. ${CLOSING}`);
  const closed = await decider(always("deny", "closed", `closed: blocked. ${CLOSING}`))("ls", contextOf());
  assert.equal(closed.reason, `closed: blocked. ${CLOSING}`);
  const long = await decider(always("deny", "long", `long: ${"x".repeat(900)}`))("ls", contextOf());
  assert.equal(long.reason.length, 400);
  assert.ok(long.reason.startsWith("long: xxx"));
  assert.ok(long.reason.endsWith(` ${CLOSING}`));
  assert.ok(long.reason.includes("... If you"));
  const own = always("deny", "own", `own: ${"y".repeat(900)} Run \`calmer pr round 7 --apply 0123456789abcdef\` yourself in a terminal.`);
  const owned = await decider(own)("ls", contextOf());
  assert.equal(owned.reason.length, 400);
  assert.ok(owned.reason.endsWith("Run `calmer pr round 7 --apply 0123456789abcdef` yourself in a terminal."));
  const asked = await decider(always("ask", "q", `q: ${"z".repeat(900)}`, { mapped: true }))("ls", contextOf());
  assert.equal(asked.reason.length, 400);
  assert.ok(asked.reason.endsWith("..."));
  assert.equal(asked.findings[0].reason, asked.reason);
});

test("a plain string is a shell call, and a shell call with no string command asks or denies by client", async () => {
  assert.equal((await decideOf()("ls", contextOf())).decision, "allow");
  for (const call of [{ tool: "shell" }, { tool: "shell", text: 7 }, { tool: "shell", text: null }]) {
    const claude = await decideOf()(call, contextOf());
    assert.equal(claude.decision, "ask", JSON.stringify(call));
    assert.equal(claude.rule, "no-command");
    assert.equal((await decideOf()(call, contextOf({ client: "codex" }))).decision, "deny");
  }
});

test("a context with no known client or no pattern list is refused and never judged", async () => {
  await assert.rejects(decideOf()("ls", contextOf({ client: "cursor" })), /unknown client/);
  await assert.rejects(decideOf()("ls", contextOf({ client: undefined })), /unknown client/);
  await assert.rejects(decideOf()("ls", contextOf({ patterns: undefined })), /context\.patterns/);
});

test("the lock rows are the same under decide as under their own", async () => {
  const result = await decideOf()("git commit -m x", contextOf());
  assert.equal(result.decision, "ask");
  assert.equal(result.rule, "lock-commit");
  assert.deepEqual(result.findings.map((entry) => entry.unit), [0]);
});
