import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { TIMEOUT_MS, resolveArgv, runExec } from "../../plugins/calmer/skills/calmer/scripts/core/drift/exec-probe.mjs";
import { GIT_READ_LIMIT_MS } from "../../plugins/calmer/skills/calmer/scripts/clients/hook-git.mjs";
import { DEFAULT_DEADLINE_MS } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { FakeRefused, fakeExec } from "./lib/fakes.mjs";
import { row } from "./lib/rows.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SPEC_PATHS = ["openspec/changes/selfheal-drift/specs/selfheal/contracts/spec.md", "openspec/specs/selfheal/contracts/spec.md"].map((path) => join(ROOT, path));

const versionRow = (extra = {}) => row({ id: "gh.version", run: ["gh", "--version"], expect: { exit: 0, version: { parse: "gh version (\\d+\\.\\d+\\.\\d+)" } }, lock: false, ...extra });
const run = (found, table, vars = {}) => {
  const exec = fakeExec(table);
  return { exec, result: runExec(found, { vars, exec }) };
};

test("a command that meets its expectation is ok and gives its version", () => {
  const { result } = run(versionRow(), { "gh --version": { stdout: "gh version 2.104.0 (2026-11-12)\n" } });
  assert.deepEqual(result, { status: "ok", version: "2.104.0" });
});

test("a command that fails its expectation is broken with the output kept as evidence", () => {
  const { result } = run(row(), { "gh api --help": { stdout: "Usage: gh api", exit: 0 } });
  assert.equal(result.status, "broken");
  assert.equal(result.cause, "changed");
  assert.match(result.detail, /missing "--include"/);
  assert.match(result.output, /Usage: gh api/);
});

test("a version below its floor is broken and marked too old", () => {
  const found = versionRow({ expect: { exit: 0, version: { parse: "gh version (\\d+\\.\\d+\\.\\d+)", min: "2.200.0" } } });
  const { result } = run(found, { "gh --version": { stdout: "gh version 2.104.0" } });
  assert.deepEqual([result.status, result.cause, result.version], ["broken", "too-old", "2.104.0"]);
});

test("a version above the newest tested one is a warning and never broken", () => {
  const found = versionRow({ expect: { exit: 0, version: { parse: "gh version (\\d+\\.\\d+\\.\\d+)", max: "2.104.0" } } });
  assert.equal(run(found, { "gh --version": { stdout: "gh version 2.104.0" } }).result.status, "ok");
  const { result } = run(found, { "gh --version": { stdout: "gh version 2.105.0" } });
  assert.deepEqual([result.status, result.cause, result.version], ["warn", "untested", "2.105.0"]);
});

test("a missing tool is not checked and not an error", () => {
  const { result } = run(versionRow(), {});
  assert.equal(result.status, "unknown");
  assert.match(result.detail, /gh is not installed/);
});

test("a timeout is not checked", () => {
  const { result } = run(versionRow(), { "gh --version": { error: "ETIMEDOUT", signal: "SIGTERM" } });
  assert.equal(result.status, "unknown");
  assert.match(result.detail, /did not answer in time/);
});

test("a tool that the exec seam refuses to start is not checked and names no jargon", () => {
  const exec = { run: () => { throw new FakeRefused("claude is not a program that calmer runs (git, gh, ps)"); } };
  const result = runExec(versionRow({ run: ["claude", "--version"] }), { vars: {}, exec });
  assert.equal(result.status, "unknown");
  assert.match(result.detail, /Calmer cannot start claude from here/);
});

test("any other error while starting a tool is not checked", () => {
  const exec = { run: () => { throw new Error("boom"); } };
  assert.equal(runExec(versionRow(), { vars: {}, exec }).status, "unknown");
});

test("a command that is not on the allowlist is refused and nothing is spawned", () => {
  const { exec, result } = run(row({ run: ["gh", "auth", "token"] }), { "gh auth token": { stdout: "ghp_x" } });
  assert.equal(result.status, "unknown");
  assert.equal(result.refused, true);
  assert.match(result.detail, /refused/);
  assert.deepEqual(exec.calls, []);
});

test("every spawn has a 30 second ceiling and runs in the folder it is given", () => {
  const { exec } = run(row({ run: ["git", "worktree", "list", "--porcelain"], needs: ["repo"], expect: {} }), { "git worktree list --porcelain": { stdout: "worktree /r" } }, { cwd: "/repo" });
  assert.equal(TIMEOUT_MS, 30_000);
  assert.deepEqual(exec.calls[0].options, { timeout: TIMEOUT_MS, cwd: "/repo" });
});

test("the probe ceiling is an inner read: no more than a git read and below the deadline of node", () => {
  assert.ok(TIMEOUT_MS <= GIT_READ_LIMIT_MS, "a probe may not wait longer than the longest inner read");
  assert.ok(TIMEOUT_MS < DEFAULT_DEADLINE_MS, "a probe must end before the deadline of node");
});

test("the contracts spec states the probe ceiling that the code uses", () => {
  const found = SPEC_PATHS.find((path) => existsSync(path));
  assert.ok(found, "the contracts spec is in neither the change nor the main specs");
  const stated = /Each probe SHALL have an? (\d+) second timeout/.exec(readFileSync(found, "utf8"));
  assert.ok(stated, "the spec has no line that states the probe timeout in seconds");
  assert.equal(Number(stated[1]) * 1000, TIMEOUT_MS);
});

test("a check that needs a repository is not checked outside one", () => {
  const { exec, result } = run(row({ run: ["git", "worktree", "list", "--porcelain"], needs: ["repo"], expect: {} }), {});
  assert.equal(result.status, "unknown");
  assert.match(result.detail, /not inside a repository/);
  assert.deepEqual(exec.calls, []);
});

test("placeholders are filled from the values given and a missing value is not checked", () => {
  assert.deepEqual(resolveArgv(["claude", "plugin", "validate", "{plugin_root}"], { plugin_root: "/p" }), ["claude", "plugin", "validate", "/p"]);
  assert.deepEqual(resolveArgv(["a", "{missing}"], {}), ["a", "{missing}"]);
  const found = row({ run: ["claude", "plugin", "validate", "{plugin_root}"], expect: {} });
  const { exec, result } = run(found, {});
  assert.equal(result.status, "unknown");
  assert.match(result.detail, /missing/);
  assert.deepEqual(exec.calls, []);
});

test("a value cannot smuggle an option into the command", () => {
  const found = row({ run: ["claude", "plugin", "validate", "{plugin_root}"], expect: {} });
  const { exec, result } = run(found, {}, { plugin_root: "--fix" });
  assert.equal(result.status, "unknown");
  assert.equal(result.refused, true);
  assert.deepEqual(exec.calls, []);
});

test("one command that two rows share is spawned once when a cache is given", () => {
  const exec = fakeExec({ "claude --version": { stdout: "2.1.145 (Claude Code)" } });
  const cache = new Map();
  const floor = row({ id: "claude.version", run: ["claude", "--version"], expect: { exit: 0, version: { parse: "(\\d+\\.\\d+\\.\\d+) \\(Claude Code\\)", min: "2.1.145" } } });
  const tested = row({ id: "claude.deny-form", run: ["claude", "--version"], expect: { exit: 0, version: { parse: "(\\d+\\.\\d+\\.\\d+) \\(Claude Code\\)", max: "2.1.145" } }, lock: false });
  assert.equal(runExec(floor, { vars: {}, exec, cache }).status, "ok");
  assert.equal(runExec(tested, { vars: {}, exec, cache }).status, "ok");
  assert.equal(exec.calls.length, 1);
});

test("the same command in two folders is spawned twice", () => {
  const exec = fakeExec({ "git worktree list --porcelain": { stdout: "worktree /r" } });
  const cache = new Map();
  const found = row({ run: ["git", "worktree", "list", "--porcelain"], needs: ["repo"], expect: {} });
  runExec(found, { vars: { cwd: "/a" }, exec, cache });
  runExec(found, { vars: { cwd: "/b" }, exec, cache });
  assert.equal(exec.calls.length, 2);
});

test("a status that is neither a number nor an error is not checked", () => {
  const exec = { run: () => ({ status: null, signal: "SIGKILL", stdout: "", stderr: "", error: null }) };
  assert.equal(runExec(versionRow(), { vars: {}, exec }).status, "unknown");
});
