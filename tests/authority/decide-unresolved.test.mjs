import assert from "node:assert/strict";
import { test } from "node:test";
import { createDecider } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide-engine.mjs";
import * as lock from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-lock.mjs";
import { contextOf, withPermissions } from "./lib/decide-kit.mjs";

const decideOf = (modules = [lock]) => createDecider(modules);
const CLIENTS = [["claude", {}], ["claude", { mode: "bypassPermissions" }], ["codex", {}], ["omp", { hasUI: true }], ["omp", { hasUI: false }]];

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

test("an unparsable call asks only when its raw text holds a word of a lock in any spelling", async () => {
  const held = await decideOf()("gh pr merge 5 'unbalanced", contextOf({ setUp: false, permissions: {} }));
  assert.ok(held.findings.some((entry) => entry.rule === "unreadable-call" && entry.decision === "ask"));
  assert.equal(held.decision, "ask");
  for (const text of ["echo 'unbalanced && ls", "echo 'unbalanced && git status", "'GIT' status 'unbalanced", "/usr/bin/git log 'unbalanced", "ls && git status"]) assert.equal((await decideOf()(text, contextOf({ setUp: false, permissions: {} }))).decision, "allow", text);
  for (const text of ["'GH' pr merge 5 'unbalanced", "/usr/bin/gh pr merge 5 'unbalanced", "./GIT push origin feat/x 'unbalanced"]) assert.equal((await decideOf()(text, contextOf({ setUp: false, permissions: {} }))).decision, "ask", text);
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

test("C89: a gh extension verb asks, an alias that cannot be read asks and an unknown git verb is a stated limit", async () => {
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
