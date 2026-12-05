import assert from "node:assert/strict";
import { test } from "node:test";
import { FAILING_OUTPUT_LINES, assertBundleSendable, buildBundle } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/bundle.mjs";

const FACTS = Object.freeze({
  calmer: { version: "1.0.1", commit: "a34eead" },
  client: { name: "claude", version: "2.1.3" },
  os: { platform: "darwin", release: "27.2.0", arch: "arm64" },
  node: "22.22.3",
  gh: "2.104.0",
  git: "2.50.1",
});
const WHO = Object.freeze({ home: "/Users/pat", user: "patricia" });
const ROW = Object.freeze({ plain: { what: "Calmer asked Claude Code which version it is.", affects: "An old Claude Code may not run checks." }, changelog: "https://github.com/anthropics/claude-code/releases" });

const refuseGitlabToken = async (text) => {
  if (/glpat-[A-Za-z0-9_-]{20}/.test(text)) throw new Error("calmer: the text holds a token");
};

test("the bundle holds only the allowlisted keys and drops everything else", () => {
  const bundle = buildBundle({ ...FACTS, repository: "acme/secret-project", issueTitle: "Fix the payroll", config: { a: 1 }, branch: "feat/payroll", worktree: "/Users/pat/w/payroll" }, { who: WHO });
  assert.deepEqual(Object.keys(bundle).sort(), ["calmer", "client", "drift", "failing", "gh", "git", "node", "os", "v"]);
  const text = JSON.stringify(bundle);
  for (const leaked of ["secret-project", "payroll", "feat/", "/Users/pat"]) assert.equal(text.includes(leaked), false, leaked);
});

test("a typed field that does not fit its type is never copied", () => {
  const bundle = buildBundle({ ...FACTS, node: "22.22.3 /Users/pat/bin/node", calmer: { version: "1.0.1; rm -rf", commit: "not-a-sha" }, client: { name: "someone-else", version: "2.1.3" } }, { who: WHO });
  assert.equal(bundle.node, null);
  assert.deepEqual(bundle.calmer, { version: null, commit: null });
  assert.equal(bundle.client.name, "unknown");
});

test("the failing command and its output are redacted, path-free and cut to forty lines", () => {
  const output = [`failed in /Users/pat/code/secret-project/src/x.mjs:3`, "token ghp_abcdefghijklmnopqrstuvwxyz012345", "mail pat@example.com user patricia", ...Array.from({ length: 60 }, (_, index) => `line ${index}`)].join("\n");
  const bundle = buildBundle({ ...FACTS, failing: { command: "calmer work FIX-1 --brief-file /Users/pat/notes/brief.md", output } }, { who: WHO, hide: ["secret-project"] });
  const lines = bundle.failing.output.split("\n");
  assert.equal(lines.length <= FAILING_OUTPUT_LINES, true);
  assert.equal(FAILING_OUTPUT_LINES, 40);
  const text = JSON.stringify(bundle);
  for (const leaked of ["/Users/pat", "secret-project", "ghp_", "pat@example.com", "patricia"]) assert.equal(text.includes(leaked), false, leaked);
  assert.match(bundle.failing.command, /^calmer work FIX-1 --brief-file <path>$/);
  assert.match(lines[0], /^failed in <path>:3$/);
});

test("urls stay whole and are not taken for paths", () => {
  const bundle = buildBundle({ ...FACTS, drift: ROW }, { who: WHO });
  assert.equal(bundle.drift.changelog, ROW.changelog);
  assert.equal(bundle.drift.what, ROW.plain.what);
  assert.equal(bundle.drift.affects, ROW.plain.affects);
});

test("a changelog that is not a plain https link is dropped", () => {
  const bundle = buildBundle({ ...FACTS, drift: { ...ROW, changelog: "http://user:pass@example.com/x" } }, { who: WHO });
  assert.equal(bundle.drift.changelog, null);
});

test("a bundle without a failing command or a drift row holds null for both", () => {
  const bundle = buildBundle({ ...FACTS }, { who: WHO });
  assert.equal(bundle.failing, null);
  assert.equal(bundle.drift, null);
});

test("a token shape that survives the redactor refuses the send and names no value", async () => {
  const bundle = buildBundle({ ...FACTS, failing: { command: "calmer work FIX-1", output: "glpat-abcdefghijklmnopqrst" } }, { who: WHO });
  await assert.rejects(() => assertBundleSendable(bundle, refuseGitlabToken), /holds a token/);
});

test("a clean bundle passes the shared masker", async () => {
  const bundle = buildBundle({ ...FACTS }, { who: WHO });
  await assertBundleSendable(bundle, refuseGitlabToken);
});

test("the home path and the user name are removed even when they sit inside other words of a command", () => {
  const bundle = buildBundle({ ...FACTS, failing: { command: "calmer work FIX-1", output: "cwd=/Users/pat\nowner patricia." } }, { who: WHO });
  assert.equal(JSON.stringify(bundle).includes("patricia"), false);
  assert.equal(JSON.stringify(bundle).includes("/Users/pat"), false);
});
