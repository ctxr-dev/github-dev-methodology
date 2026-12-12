import assert from "node:assert/strict";
import { test } from "node:test";
import { FAILING_OUTPUT_LINES, assertBundleSendable, buildBundle } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/bundle.mjs";

const FACTS = Object.freeze({
  calmer: { version: "1.0.1" },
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
  const bundle = buildBundle({ ...FACTS, node: "22.22.3 /Users/pat/bin/node", calmer: { version: "1.0.1; rm -rf" }, client: { name: "someone-else", version: "2.1.3" } }, { who: WHO });
  assert.equal(bundle.node, null);
  assert.deepEqual(bundle.calmer, { version: null });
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

const outputOf = (output) => buildBundle({ ...FACTS, failing: { command: "calmer doctor", output } }, { who: WHO }).failing.output;
const noneOf = (text, words) => words.forEach((word) => assert.equal(text.includes(word), false, `${word} in ${text}`));

test("M7: a file URL of a Node stack frame is one path, whether it sits under the home or not", () => {
  const stack = ["file:///Users/pat/clients/acme-corp/payroll/src/y.mjs:1", "Error: boom in payroll", "    at boom (file:///Users/pat/clients/acme-corp/payroll/src/y.mjs:1:25)", "    at file://localhost/opt/acme-corp/tool/y.mjs:7:3"].join("\n");
  const text = outputOf(stack);
  noneOf(text, ["acme-corp", "clients", "file://", "/Users/pat", "~/"]);
  assert.equal(text, ["<path>:1", "Error: boom in payroll", "    at boom (<path>:1:25)", "    at <path>:7:3"].join("\n"));
});

test("M7: a file URL keeps a space as %20 and still counts as one path", () => {
  const text = outputOf("at file:///Users/pat/My%20Clients/acme/y.mjs:2:1");
  noneOf(text, ["Clients", "acme", "%20"]);
  assert.equal(text, "at <path>:2:1");
});

test("M7: a quoted path with a space is one path, under the home or not", () => {
  const text = outputOf(["Error: ENOENT: no such file or directory, open '/Users/pat/Documents/My Clients/acme/notes.txt'", 'cannot read "/Volumes/Big Disk/acme corp/plan.md" now', "tried `~/Q3 Payroll.xlsx/x`", "open '/Volumes/Big Disk/Q3 Payroll v2.xlsx' failed"].join("\n"));
  noneOf(text, ["Clients", "acme", "notes", "Disk", "plan", "Payroll", "Documents", "v2"]);
  assert.equal(text, ["Error: ENOENT: no such file or directory, open '<path>'", 'cannot read "<path>" now', "tried `<path>`", "open '<path>' failed"].join("\n"));
});

test("M7: an unquoted path under the home may hold spaces in any segment", () => {
  const text = outputOf(["cwd=/Users/pat/Documents/My Clients/acme/src", "wrote /Users/pat/Documents/Q3 Payroll v2", "at x (/Users/pat/My Clients/acme/y.mjs:4:2)", "then /opt/My Tools/acme/bin ran"].join("\n"));
  noneOf(text, ["Clients", "acme", "Payroll", "Documents", "Tools"]);
  assert.equal(text, ["cwd=<path>", "wrote <path>", "at x (<path>:4:2)", "then <path> ran"].join("\n"));
});

test("M7: words around a path stay readable and a plain path still gives one marker", () => {
  assert.equal(outputOf("see /opt/acme/a and /opt/acme/b now"), "see <path> and <path> now");
  assert.equal(outputOf("code 1 at /Users/pat/code/x.mjs: failed"), "code 1 at <path>: failed");
});

test("R4: an unquoted path outside the home whose last segment holds a space is one path when a line number, a bracket or a file extension closes it", () => {
  const text = outputOf(["ENOENT /opt/app/Q3 payroll.xlsx", "at f (/srv/a b/c.mjs:3:4)", "error /opt/my app/x.js:1:2 done", "at g (/opt/app/Q3 payroll.mjs:3:4)", "open /opt/app/Q3 payroll v2.xlsx:7", "wrote (/opt/app/Q3 payroll)", "cannot read /opt/app/Q3 payroll.xlsx: denied"].join("\n"));
  noneOf(text, ["payroll", "xlsx", "mjs", "Q3", "app"]);
  assert.equal(text, ["ENOENT <path>", "at f (<path>:3:4)", "error <path>:1:2 done", "at g (<path>:3:4)", "open <path>:7", "wrote (<path>)", "cannot read <path>: denied"].join("\n"));
});

test("R4: words after an unquoted path outside the home stay readable when nothing closes the path", () => {
  assert.equal(outputOf("then /opt/acme/bin ran"), "then <path> ran");
  assert.equal(outputOf("see /opt/acme/a and then: b"), "see <path> and then: b");
  assert.equal(outputOf("see /opt/acme/a and (b) now"), "see <path> and (b) now");
  assert.equal(outputOf("code 1 at /opt/acme/x.mjs: failed"), "code 1 at <path>: failed");
});
