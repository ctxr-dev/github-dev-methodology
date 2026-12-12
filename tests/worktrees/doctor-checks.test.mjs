import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/worktrees-leases.mjs";

const IDENTITY = { host: "github.com", owner: "acme", repo: "widgets" };
const execOf = ({ refuse = false, status = 0, stdout = "" } = {}) => ({
  binary: () => {
    if (refuse) throw Object.assign(new Error("not recorded"), { name: "ExecRefused" });
    return "/usr/bin/git";
  },
  run: (tool, args, options) => {
    assert.equal(tool, "git");
    assert.deepEqual(args, ["config", "--show-origin", "--get", "remote.origin.url"]);
    assert.equal(options.cwd, "/repo");
    return { status, stdout };
  },
});
const portsOf = (exec, extra = {}) => ({ home: "/h/.calmer", env: {}, cwd: "/repo", exec, ...extra });
const SAME = { id: "worktree-origin", level: "ok", message: "this worktree reads the same origin as the common config" };
const ROOTS = { id: "client-roots", level: "ok", message: "no client worktree root points at the Calmer root (read: OMP worktree.base not set, Codex worktree root not known; the OMP project settings are not read)" };
const LEGACY = { id: "worktrees-root", level: "ok", message: "worktrees live in /h/.calmer/worktrees (the legacy folder inside the Calmer home: no root is recorded)" };

test("doctorChecks prints nothing when the machine has no home", () => {
  assert.deepEqual(doctorChecks(portsOf(execOf(), { home: null })), []);
});

test("doctorChecks leaves out the origin line while git is not recorded or cannot answer", () => {
  assert.deepEqual(doctorChecks(portsOf(execOf({ refuse: true }))), [LEGACY, ROOTS]);
  assert.deepEqual(doctorChecks(portsOf(execOf({ status: 1 }))), [LEGACY, ROOTS]);
});

test("doctorChecks reads the origin from the common config, or warns when the worktree config overrides it", () => {
  assert.deepEqual(doctorChecks(portsOf(execOf({ stdout: "file:/repo/.git/config\thttps://github.com/acme/widgets.git\n" }))), [SAME, LEGACY, ROOTS]);
  const warned = doctorChecks(portsOf(execOf({ stdout: "file:/repo/.git/config.worktree\thttps://github.com/acme/other.git\n" })));
  assert.deepEqual(warned[0], { id: "worktree-origin", level: "warn", message: "this worktree overrides remote.origin.url through extensions.worktreeConfig, so it differs from the common config" });
});

test("doctorChecks warns for a client root that holds the Calmer root, and gives the snippets as an ok line", () => {
  const lines = doctorChecks(portsOf(execOf({ refuse: true }), { env: { OMP_WORKTREE_DIR: "/h/.calmer/worktrees" }, identity: IDENTITY }));
  assert.deepEqual(lines.map((line) => [line.id, line.level]), [["worktrees-root", "ok"], ["client-roots", "warn"], ["client-snippets", "ok"]]);
  assert.match(lines[1].message, /^OMP_WORKTREE_DIR is \/h\/.calmer\/worktrees, which is the Calmer worktrees root/);
  assert.match(lines[2].message, /^Claude additionalDirectories entry: .*; Codex line: writable_roots = \[/);
  assert.deepEqual(Object.keys(lines[2]), ["id", "level", "message"]);
});

function homeWithRoot(t, root) {
  const home = mkdtempSync(join(tmpdir(), "calmer-doctor-root-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  writeFileSync(join(home, "config.json"), JSON.stringify({ v: 2, scope: "global", set: { "worktrees.root": root } }));
  return home;
}

test("D852: doctorChecks names the recorded worktrees root and aims the client checks and the snippets at it", (t) => {
  const home = homeWithRoot(t, "/Users/u/Calmer/worktrees");
  const lines = doctorChecks(portsOf(execOf({ refuse: true }), { home, env: { OMP_WORKTREE_DIR: "/Users/u/Calmer/worktrees" }, identity: IDENTITY }));
  assert.deepEqual(lines.map((line) => [line.id, line.level]), [["worktrees-root", "ok"], ["client-roots", "warn"], ["client-snippets", "ok"]]);
  assert.equal(lines[0].message, "worktrees live in /Users/u/Calmer/worktrees (the root recorded in the Calmer home config)");
  assert.match(lines[1].message, /^OMP_WORKTREE_DIR is \/Users\/u\/Calmer\/worktrees, which is the Calmer worktrees root/);
  assert.ok(lines[2].message.includes('"/Users/u/Calmer/worktrees/github.com/acme/widgets"'));
});

test("D852: doctorChecks does not warn about the legacy folder once a root is recorded elsewhere", (t) => {
  const home = homeWithRoot(t, "/Users/u/Calmer/worktrees");
  const lines = doctorChecks(portsOf(execOf({ refuse: true }), { home, env: { OMP_WORKTREE_DIR: join(home, "worktrees") } }));
  assert.deepEqual(lines.map((line) => [line.id, line.level]), [["worktrees-root", "ok"], ["client-roots", "ok"]]);
});

test("D895: doctorChecks fails a recorded worktrees root that is the Calmer home, lies inside it or holds it", (t) => {
  const home = homeWithRoot(t, "/Users/u/Calmer/worktrees");
  for (const root of [home, join(home, "work"), dirname(home)]) {
    writeFileSync(join(home, "config.json"), JSON.stringify({ v: 2, scope: "global", set: { "worktrees.root": root } }));
    const [line] = doctorChecks(portsOf(execOf({ refuse: true }), { home }));
    assert.deepEqual([line.id, line.level], ["worktrees-root", "fail"], root);
    assert.equal(line.message, `worktrees root ${root} overlaps the Calmer home ${home}: set a folder that is not inside it and does not hold it with calmer config set --scope global worktrees.root <absolute folder>`);
  }
});

test("D895: doctorChecks keeps the legacy folder of the home and a folder beside the home ok", (t) => {
  const home = homeWithRoot(t, "/Users/u/Calmer/worktrees");
  for (const root of [join(home, "worktrees"), `${home}-work`]) {
    writeFileSync(join(home, "config.json"), JSON.stringify({ v: 2, scope: "global", set: { "worktrees.root": root } }));
    const [line] = doctorChecks(portsOf(execOf({ refuse: true }), { home }));
    assert.deepEqual([line.id, line.level], ["worktrees-root", "ok"], root);
  }
});
