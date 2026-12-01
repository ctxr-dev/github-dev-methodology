import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { rows, writesProtectedFile } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-file-tools.mjs";

const root = realpathSync(mkdtempSync(join(tmpdir(), "rows-file-tools-")));
after(() => rmSync(root, { recursive: true, force: true }));

const account = join(root, "account");
const calmerHome = join(account, ".calmer");
const sentinel = join(account, ".calmer.configured");
const switchFile = join(calmerHome, "state", "switch.json");
mkdirSync(join(calmerHome, "state"), { recursive: true });
mkdirSync(join(account, "work"), { recursive: true });
writeFileSync(sentinel, calmerHome);
writeFileSync(switchFile, "{}");
writeFileSync(join(account, "work", "note.txt"), "x");
symlinkSync(sentinel, join(account, "work", "sentinel-link"));
symlinkSync(account, join(root, "account-link"));
symlinkSync(join(calmerHome, "state"), join(account, "work", "state-link"));

const CLAUDE = ["Edit", "Write", "MultiEdit", "NotebookEdit"];
const EVERY_TOOL = [...CLAUDE, "apply_patch", "edit", "write"];
const context = { account, calmerHome, cwd: join(account, "work") };
const row = rows[0];
const hit = (tool, path, ctx = context) => writesProtectedFile({ tool, path }, ctx);

test("the module names one row, the sentinel file-tool rule", () => {
  assert.deepEqual(rows.map((entry) => entry.id), ["sentinel-file-tool"]);
  assert.equal(typeof row.match, "function");
});

test("every file tool of every client is denied on the sentinel and on the switch file", () => {
  for (const tool of EVERY_TOOL) {
    assert.equal(hit(tool, sentinel), true, `${tool} sentinel`);
    assert.equal(hit(tool, switchFile), true, `${tool} switch`);
  }
});

test("the home forms of a path are read: tilde, relative to the working folder, dot and dot-dot", () => {
  const forms = ["~/.calmer.configured", "../.calmer.configured", "./../.calmer.configured", `${account}/work/../.calmer.configured`, `${account}/./.calmer.configured`];
  for (const path of forms) assert.equal(hit("Edit", path), true, path);
  assert.equal(hit("Write", "../.calmer/state/switch.json"), true);
  assert.equal(hit("Write", "~/.calmer/state/switch.json"), true);
  assert.equal(hit("Write", `${calmerHome}/work/../state/switch.json`), true);
});

test("a link to the sentinel, a link to the state folder, a linked home and a dot-dot through a link are the same file", () => {
  assert.equal(hit("Write", join(account, "work", "sentinel-link")), true);
  assert.equal(hit("Write", join(account, "work", "state-link", "switch.json")), true);
  assert.equal(hit("Edit", join(root, "account-link", ".calmer.configured")), true);
  assert.equal(hit("Edit", `${account}/work/state-link/../../.calmer.configured`), true);
  assert.equal(hit("Write", `${account}/work/state-link/../state/switch.json`), true);
  assert.equal(hit("Edit", join(root, "account-link", ".calmer", "state", "switch.json")), true);
});

test("a case variant of the name is the same file on a case-insensitive disk", () => {
  assert.equal(hit("Write", join(account, ".Calmer.Configured")), true);
  assert.equal(hit("Write", join(calmerHome, "State", "Switch.JSON")), true);
});

test("an upper-case or lower-case spelling of a tool name reads as the same tool", () => {
  for (const tool of ["EDIT", "multiedit", "notebookedit", "Apply_Patch", "WRITE"]) assert.equal(hit(tool, sentinel), true, tool);
});

test("the row reads no repository setting and no authority value", () => {
  for (const authority of ["allow", "ask", "never", "scoped", undefined]) {
    for (const repo of [null, undefined, { setUp: false }, { setUp: true }]) {
      assert.equal(hit("Write", sentinel, { ...context, authority, repo }), true, `${authority} ${repo}`);
      assert.equal(hit("edit", switchFile, { ...context, authority, repo }), true, `${authority} ${repo}`);
    }
  }
});

test("without a known home the sentinel is still denied and nothing else is", () => {
  for (const ctx of [{ account, calmerHome: null, cwd: account }, { account, cwd: account }]) {
    assert.equal(hit("Write", sentinel, ctx), true);
    assert.equal(hit("Write", switchFile, ctx), false);
  }
});

test("near misses, other files, other tools and unreadable units pass", () => {
  const passes = [`${sentinel}.bak`, join(account, "work", ".calmer.configured"), join(calmerHome, "config.json"), join(calmerHome, "state", "node-path"), `${switchFile}.bak`, join(calmerHome, "state"), join(calmerHome, "switch.json"), join(account, "work", "note.txt"), "note.txt", join(account, ".calmer.configured", "x")];
  for (const path of passes) assert.equal(hit("Write", path), false, path);
  for (const tool of ["Read", "Bash", "Grep", "NotebookRead", "mcp__x__write", "", undefined, null]) assert.equal(hit(tool, sentinel), false, String(tool));
  for (const path of ["", undefined, null, 5, {}, ["x"]]) assert.equal(hit("Write", path), false, String(path));
  assert.equal(writesProtectedFile(null, context), false);
  assert.equal(writesProtectedFile({}, context), false);
});

test("the realpath of the context is the one that is asked, and a failing one leaves the literal path", () => {
  const asked = [];
  const realpath = (path) => {
    asked.push(path);
    if (path === join(account, "work", "alias")) return sentinel;
    throw Object.assign(new Error("gone"), { code: "ENOENT" });
  };
  assert.equal(hit("Write", join(account, "work", "alias"), { ...context, realpath }), true);
  assert.equal(asked.includes(join(account, "work", "alias")), true);
  assert.equal(hit("Write", join(account, "work", "other"), { ...context, realpath }), false);
  assert.equal(hit("Write", sentinel, { ...context, realpath }), true);
});

test("a realpath that answers null for a path that does not exist leaves the literal path", () => {
  const nullForMissing = (path) => (existsSync(path) ? realpathSync.native(path) : null);
  const ctx = { ...context, realpath: nullForMissing };
  assert.equal(hit("Write", sentinel, ctx), true);
  assert.equal(hit("Write", join(account, "work", "sentinel-link"), ctx), true);
  assert.equal(hit("Write", join(account, "work", "missing", "x.txt"), ctx), false);
  assert.equal(hit("Write", `${account}/work/missing/../../.calmer.configured`, ctx), true);
});

test("the row answers null for a pass and a deny with the closing line for a hit", () => {
  assert.equal(row.match({ tool: "Write", path: join(account, "work", "other") }, context), null);
  assert.equal(row.match({ tool: "Read", path: sentinel }, context), null);
  const result = row.match({ tool: "Write", path: sentinel }, context);
  assert.equal(result.decision, "deny");
  assert.equal(result.rule, "sentinel-file-tool");
  assert.match(result.reason, /run the same command yourself in a terminal\.$/);
});
