import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_ROOT, SKILL_DIR } from "../seams/lib/tmp.mjs";
import { loadGuardData } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-data.mjs";
import { checkHookData } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-checks.mjs";
import { exportVerdict, hookEnvVerdict, isAllowedHookEnv, mcpTierOf, mcpTiers, nestedClientOf, nestedEnvHits, nestedFlagHits } from "../../plugins/calmer/skills/calmer/scripts/core/authority/hook-data.mjs";

const guard = loadGuardData(join(SKILL_DIR, "assets/guard"));
const g = (text) => ["git", ...text.split(" ")];

const { hookEnvAllow, hookSwitches, mcpWriteTools } = guard;

test("the allow-list holds exactly the names of the plan and the six verbs that run hooks", () => {
  assert.deepEqual(hookEnvAllow.verbs, ["commit", "push", "merge", "rebase", "pull", "am"]);
  assert.deepEqual(hookEnvAllow.allow.map((rule) => rule.name + ":" + rule.match), ["GIT_AUTHOR_:prefix", "GIT_COMMITTER_:prefix", "TZ:exact", "LANG:exact", "LC_:prefix", "GIT_EDITOR:exact", "GIT_SEQUENCE_EDITOR:exact"]);
});

test("a name outside the list asks, a hook manager switch asks, HUSKY and SKIP and the Calmer words deny", () => {
  for (const name of ["TZ", "LC_ALL", "GIT_AUTHOR_NAME", "GIT_EDITOR"]) assert.equal(hookEnvVerdict(name, hookEnvAllow, hookSwitches), "pass", name);
  for (const name of ["LEFTHOOK", "OVERCOMMIT_DISABLE", "LANGUAGE", "TZX", "lc_all", "GIT_SSH_COMMAND"]) assert.equal(hookEnvVerdict(name, hookEnvAllow, hookSwitches), "ask", name);
  for (const name of ["HUSKY", "SKIP", "CALMER_GUARD", "CALMER_SECRETS", "CALMER_HOME"]) assert.equal(hookEnvVerdict(name, hookEnvAllow, hookSwitches), "deny", name);
  assert.equal(isAllowedHookEnv("GIT_AUTHOR", hookEnvAllow), false);
});

test("an export judges only the names that matter and lets every other name pass", () => {
  assert.equal(exportVerdict("HUSKY", hookSwitches), "deny");
  assert.equal(exportVerdict("CALMER_HOME", hookSwitches), "deny");
  assert.equal(exportVerdict("LEFTHOOK", hookSwitches), "ask");
  for (const name of ["TZ", "PATH", "GIT_AUTHOR_NAME"]) assert.equal(exportVerdict(name, hookSwitches), "pass", name);
});

test("an MCP name is a write name when it holds a token, whatever its case or prefix", () => {
  for (const name of mcpWriteTools.positives) assert.equal(mcpTierOf(name, mcpWriteTools), "write", name);
  for (const name of mcpWriteTools.nearMisses) assert.equal(mcpTierOf(name, mcpWriteTools), "read", name);
  assert.deepEqual(mcpTiers("create_branch", mcpWriteTools), [1, 2]);
  assert.deepEqual(mcpTiers("get_file_contents", mcpWriteTools), [1]);
  assert.equal(mcpTierOf("mcp__x__MERGE", mcpWriteTools), "write");
});

test("nested clients are found by binary name and their switches by flag and value", () => {
  assert.equal(nestedClientOf("/usr/local/bin/claude", hookSwitches), "claude");
  assert.equal(nestedClientOf("git", hookSwitches), null);
  const hit = (words) => nestedFlagHits(words, hookSwitches).hits.map((entry) => entry.effect);
  assert.deepEqual(hit(["claude", "--bare", "-p", "x"]), ["hooks-off"]);
  assert.deepEqual(hit(["claude", "--permission-mode", "bypassPermissions", "-p", "x"]), ["answers-asks"]);
  assert.deepEqual(hit(["claude", "--permission-mode=acceptEdits"]), ["answers-asks"]);
  assert.deepEqual(hit(["claude", "--permission-mode", "plan"]), []);
  assert.deepEqual(hit(["claude", "-p", "hello"]), []);
  assert.deepEqual(hit(["codex", "exec", "--yolo", "x"]), ["answers-asks"]);
  assert.deepEqual(hit(["codex", "-a", "never", "exec", "x"]), ["answers-asks"]);
  assert.deepEqual(hit(["codex", "--ask-for-approval=never"]), ["answers-asks"]);
  assert.deepEqual(hit(["codex", "-a", "on-request"]), []);
  assert.deepEqual(hit(["codex", "-c", "features.hooks=false", "exec", "x"]), ["hooks-off"]);
  assert.deepEqual(hit(["codex", "--config", "approval_policy=never"]), ["answers-asks"]);
  assert.deepEqual(hit(["codex", "-c", "model=x"]), []);
  assert.deepEqual(hit(["codex", "--disable", "hooks"]), ["hooks-off"]);
  assert.deepEqual(hit(["codex", "--disable", "other"]), []);
  assert.deepEqual(hit(["codex", "--dangerously-bypass-hook-trust"]), ["none"]);
  assert.deepEqual(hit(["omp", "--no-extensions", "-p", "x"]), ["hooks-off"]);
  assert.deepEqual(hit(["omp", "--approval-mode=yolo"]), ["answers-asks"]);
  assert.deepEqual(hit(["omp", "--approval-mode", "always-ask"]), []);
  assert.deepEqual(nestedFlagHits(["git", "--bare"], hookSwitches), { client: null, hits: [] });
});

test("the home and Calmer variables in front of a client are named for each client", () => {
  assert.deepEqual(nestedEnvHits(["CLAUDE_CONFIG_DIR", "PATH"], "claude", hookSwitches), [{ name: "CLAUDE_CONFIG_DIR", effect: "moves-home" }]);
  assert.deepEqual(nestedEnvHits(["PI_CONFIG_DIR", "CALMER_GUARD"], "omp", hookSwitches), [{ name: "PI_CONFIG_DIR", effect: "moves-plugin-layer" }, { name: "CALMER_GUARD", effect: "calmer-word" }]);
  assert.deepEqual(nestedEnvHits(["CODEX_HOME"], "claude", hookSwitches), []);
  assert.deepEqual(nestedEnvHits(["XDG_CONFIG_HOME"], "codex", hookSwitches), [{ name: "XDG_CONFIG_HOME", effect: "none" }]);
});

const FLAG = /(?:^|[\s(/])(--?[A-Za-z][A-Za-z-]*)/g;
const ENV = /\b([A-Z][A-Z0-9_]{3,})\b/g;

test("every visible flag and variable that wave 0 measured for each client is in the data", () => {
  for (const client of ["claude", "codex", "omp"]) {
    const fixture = JSON.parse(readFileSync(join(REPO_ROOT, "tests/fixtures/live/clients/" + client + "-nested.json"), "utf8"));
    const rows = fixture.summary.hooksOffSwitches.filter((row) => row.visibleToGuard === true && (row.kind === "flag" || row.kind === "env"));
    assert.ok(rows.length >= 4, client);
    const flags = new Set(hookSwitches.clients[client].flags.map((spec) => spec.flag));
    const names = new Set(hookSwitches.clients[client].env.map((spec) => spec.name));
    for (const row of rows) {
      const found = row.kind === "flag" ? [...row.switch.matchAll(FLAG)].map((match) => match[1]) : [...row.switch.matchAll(ENV)].map((match) => match[1]);
      assert.ok(found.length > 0, client + ": " + row.switch);
      for (const word of found) assert.ok((row.kind === "flag" ? flags : names).has(word), client + " lacks " + word + " of " + row.switch);
    }
  }
});

test("the data check fails for an unknown effect, a binary-less client and a misread name", () => {
  assert.deepEqual(checkHookData(guard), []);
  const effect = structuredClone(guard);
  effect.hookSwitches.clients.omp.flags[0].effect = "magic";
  assert.match(checkHookData(effect).join("\n"), /unknown effect magic/);
  const binary = structuredClone(guard);
  binary.hookSwitches.clients.codex.binaries = [];
  assert.match(checkHookData(binary).join("\n"), /codex names no binary/);
  const allowed = structuredClone(guard);
  allowed.hookEnvAllow.nearMisses.push("TZ");
  assert.match(checkHookData(allowed).join("\n"), /TZ is allowed/);
  const write = structuredClone(guard);
  write.mcpWriteTools.nearMisses.push("merge_x");
  assert.match(checkHookData(write).join("\n"), /merge_x is a write name/);
});
