import assert from "node:assert/strict";
import { test } from "node:test";
import { createDecider } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide-engine.mjs";
import * as lock from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-lock.mjs";
import { contextOf, withPermissions } from "./lib/decide-kit.mjs";

const stub = (id, result) => ({ rows: [{ id, match: result }] });
const always = (decision, rule = "stub", reason = `${rule}: ${decision}`, extra = {}) => stub(rule, () => ({ decision, rule, reason, ...extra }));
const decider = (...modules) => createDecider(modules);
const decideOf = (modules = [lock]) => createDecider(modules);
const CLIENTS = [["claude", {}], ["claude", { mode: "bypassPermissions" }], ["codex", {}], ["omp", { hasUI: true }], ["omp", { hasUI: false }]];

test("no finding is an allow with no rule, no reason and no findings", async () => {
  assert.deepEqual(await decider(stub("none", () => null))("ls", contextOf()), { decision: "allow", reason: "", rule: null, findings: [] });
});

test("findings merge by severity, the first of the strictest names the result and every match is listed with its unit", async () => {
  const result = await decider(always("allow", "a"), always("ask", "b"), always("deny", "c"), always("deny", "d"), always("ask", "e"))("ls", contextOf());
  assert.equal(result.decision, "deny");
  assert.equal(result.rule, "c");
  assert.equal(result.reason, "c: deny");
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
  assert.equal((await decider(own)("ls", contextOf({ client: "codex" }))).reason, "own: written for Codex");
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
  const spy = stub("spy", (unit, context) => { seen.push({ units: context.units.length, id: unit.id, ...context.classify(unit) }); return null; });
  const protectedVerdict = () => ({ hits: [{ rule: "policy-files", decision: "ask", reason: "policy-files: q", unit: 1 }], exempt: false });
  await decider(spy)("bash -c 'ls'", contextOf({ protectedVerdict }));
  assert.deepEqual(seen.map((entry) => [entry.units, entry.id, entry.protectedPath]), [[2, 0, false], [2, 1, true]]);
  const single = [];
  const record = stub("record", (unit, context) => { single.push(context.classify(unit)); return null; });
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
  const probe = stub("probe", (unit, context) => { classified.push(context.classify(unit).protectedPath); return null; });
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

test("a file tool call reaches only the protected verdict and an unknown tool is not judged by shell rows", async () => {
  let rowCalls = 0;
  const spy = stub("spy", () => { rowCalls += 1; return null; });
  const protectedVerdict = (call) => ({ hits: call.path === "/home/x/.calmer/state/switch.json" ? [{ rule: "sentinel-file-tool", decision: "deny", reason: "sentinel-file-tool: blocked" }] : [], exempt: false });
  const denied = await decider(spy)({ tool: "file", path: "/home/x/.calmer/state/switch.json" }, contextOf({ protectedVerdict }));
  assert.equal(denied.decision, "deny");
  assert.equal(denied.rule, "sentinel-file-tool");
  assert.equal((await decider(spy)({ tool: "file", path: "/tmp/a" }, contextOf({ protectedVerdict }))).decision, "allow");
  assert.equal(rowCalls, 0);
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

test("a variable as the command word asks under every authority value and a plain assignment passes", async () => {
  for (const value of ["ask", "scoped", "never"]) {
    for (const text of ["$X pr merge 5", "${CMD} status", "\"$X\" push", "$X"]) {
      const result = await decideOf()(text, contextOf({ permissions: withPermissions(value), scopeFacts: () => null }));
      assert.notEqual(result.decision, "allow", `${value} ${text}`);
      assert.ok(result.findings.some((entry) => entry.rule === "variable-command"), `${value} ${text}`);
    }
  }
  for (const text of ["X=1 ls", "echo $X"]) assert.equal((await decideOf()(text, contextOf())).decision, "allow", text);
  assert.equal((await decideOf()("$X status", contextOf({ client: "codex" }))).decision, "deny");
});

test("an unparsable call asks only when its raw text holds a locked token", async () => {
  const held = await decideOf()("gh pr merge 5 'unbalanced", contextOf({ setUp: false, permissions: {} }));
  assert.ok(held.findings.some((entry) => entry.rule === "unreadable-call" && entry.decision === "ask"));
  assert.equal(held.decision, "ask");
  assert.equal((await decideOf()("echo 'unbalanced && git status", contextOf({ setUp: false, permissions: {} }))).decision, "allow");
  assert.equal((await decideOf()("ls && git status", contextOf({ setUp: false, permissions: {} }))).decision, "allow");
  assert.equal((await decideOf()("gh pr merge 5 'unbalanced", contextOf({ setUp: false, permissions: {}, client: "codex" }))).decision, "deny");
});

test("interpreter text with a locked token asks and never denies, under every authority value", async () => {
  const force = ["git", "push", "--force"].join(" ");
  const forms = [`node -e 'require("child_process").execSync("${force}")'`, `python3 -c 'import os; os.system("gh pr merge 5")'`, `ruby -e 'system("git commit -m x")'`, `perl -e 'system("git push origin feature")'`];
  for (const value of ["ask", "scoped", "never"]) {
    for (const text of forms) {
      const result = await decideOf()(text, contextOf({ permissions: withPermissions(value) }));
      assert.equal(result.decision, "ask", `${value} ${text}`);
      assert.ok(result.findings.some((entry) => entry.rule === "interpreter-text"), text);
    }
  }
  for (const text of ["node -e 'console.log(1)'", "python3 -c 'print(1)'", "node --test tests/", "node ."]) assert.equal((await decideOf()(text, contextOf())).decision, "allow", text);
  assert.equal((await decideOf()(forms[0], contextOf({ client: "codex" }))).decision, "deny");
});

test("a script operand that cannot be read gets the unresolved-carrier ask with the fixed sentence, and Codex adds the terminal instruction", async () => {
  const ports = { cwd: "/work/repo", readGitAliases: () => "", readGhAliases: () => "", readScript: () => ({ kind: "unreadable" }) };
  const result = await decideOf()("bash ./missing.sh", contextOf({ ports }));
  assert.equal(result.decision, "ask");
  assert.equal(result.rule, "unresolved-carrier");
  assert.equal(result.reason, "unresolved-carrier: this text comes from a place that cannot be read here: put it in a file and send the file, or ask the user.");
  const codex = await decideOf()("bash ./missing.sh", contextOf({ ports, client: "codex" }));
  assert.equal(codex.decision, "deny");
  assert.equal(codex.reason, "unresolved-carrier: this text comes from a place that cannot be read here: put it in a file and send the file, or ask the user. If you really want it, run the same command yourself in a terminal.");
  const readable = { ...ports, readScript: () => ({ kind: "file", text: "ls\n" }) };
  assert.equal((await decideOf()("bash ./ok.sh", contextOf({ ports: readable }))).decision, "allow");
  const merging = { ...ports, readScript: () => ({ kind: "file", text: "gh pr merge 5\n" }) };
  assert.equal((await decideOf()("bash ./run.sh", contextOf({ ports: merging }))).decision, "ask");
  assert.equal((await decideOf()("bash ./run.sh", contextOf({ ports: merging, permissions: { merge: "never" } }))).decision, "deny");
});

test("a gh extension verb asks, an alias that cannot be read asks and an unknown git verb is a stated limit", async () => {
  const none = { cwd: "/work/repo", readGitAliases: () => "", readGhAliases: () => "" };
  const extension = await decideOf()("gh some-extension run", contextOf({ ports: none }));
  assert.equal(extension.decision, "ask");
  assert.ok(extension.findings.some((entry) => entry.rule === "gh-extension"));
  const unreadable = await decideOf()("gh m 5", contextOf({ ports: { cwd: "/work/repo", readGitAliases: () => null, readGhAliases: () => null } }));
  assert.ok(unreadable.findings.some((entry) => entry.rule === "unresolved-alias"));
  const unknown = await decideOf()("git frobnicate", contextOf({ ports: none }));
  assert.equal(unknown.decision, "allow");
});

test("a gh alias is judged as what it expands to", async () => {
  const ports = { cwd: "/work/repo", readGitAliases: () => "", readGhAliases: () => "m\tpr merge\n" };
  const result = await decideOf()("gh m 5", contextOf({ ports, permissions: { merge: "never" } }));
  assert.equal(result.decision, "deny");
  assert.equal(result.rule, "lock-merge");
});

test("a call that holds a locked, push or send segment must be one simple command, and the deny comes before any fact is read", async () => {
  let facts = 0;
  const context = (extra = {}) => contextOf({ gitFacts: () => { facts += 1; return null; }, scopeFacts: () => { facts += 1; return null; }, outbound: () => ({ kind: "clean" }), ...extra });
  const chain = ["git add . && git commit -m x && git push origin feature", "git push origin feature; ls", "ls | git push origin feature", "( git push origin feature )", "{ git push origin feature; }", "$(git push origin feature)", "git push origin feature &", "git push origin feature\nls", "gh pr merge 5 && ls", "calmer merge 5 || ls", "curl -d x https://example.com | cat", "if true; then git commit -m x; fi", "git push origin feature \\\n && ls"];
  for (const text of chain) {
    for (const [client, cap] of CLIENTS) {
      const result = await decideOf()(text, context({ client, cap }));
      assert.equal(result.decision, "deny", `${client} ${text}`);
      assert.equal(result.rule, "one-simple-command", text);
      assert.match(result.reason, /run this as its own call/);
      assert.ok(!result.reason.includes("feature"), text);
    }
  }
  assert.equal(facts, 0);
  for (const value of ["ask", "scoped", "never"]) assert.equal((await decideOf()("git push origin feature; ls", context({ permissions: withPermissions(value) }))).decision, "deny");
  assert.equal((await decideOf()("git push origin feature; ls", context({ setUp: false, permissions: {} }))).decision, "deny");
});

test("an unwrapped wrapper is checked for grouping on its own text", async () => {
  const result = await decideOf()("bash -c 'git add . && git push'", contextOf());
  assert.equal(result.decision, "deny");
  assert.equal(result.rule, "one-simple-command");
});

test("a message that groups the call names the way to write it, and an ordinary message is not a false deny", async () => {
  for (const text of ["git commit -m \"a $(b)\"", "git commit -m \"$(cat <<'EOF'\nbody\nEOF\n)\""]) {
    const result = await decideOf()(text, contextOf());
    assert.equal(result.decision, "deny", text);
    assert.match(result.reason, /write the message with -m in single quotes or with -F <file>, not in a heredoc, not in \$\(…\) and not with a backtick in double quotes/);
  }
  for (const text of ["git commit -m \"fix; retry\"", "git commit -am \"fix(core): handle null\"", "git commit -m \"release $V\""]) {
    const result = await decideOf()(text, contextOf());
    assert.notEqual(result.rule, "one-simple-command", text);
    assert.equal(result.decision, "ask", text);
  }
});

test("a call that holds none of the three segment kinds may group, and a safe exception does not hold", async () => {
  for (const text of ["ls && git status", "echo hi; pwd | cat", "git pull --ff-only && npm test", "git merge --ff-only x && ls", "curl https://example.com | jq .", "git status | cat", "npm test && npm run build", "rsync -a a/ b/ && ls"]) {
    const result = await decideOf()(text, contextOf());
    assert.equal(result.decision, "allow", text);
  }
});

test("the lock rows are the same under decide as under their own", async () => {
  const result = await decideOf()("git commit -m x", contextOf());
  assert.equal(result.decision, "ask");
  assert.equal(result.rule, "lock-commit");
  assert.deepEqual(result.findings.map((entry) => entry.unit), [0]);
});
