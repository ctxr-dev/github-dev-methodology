import assert from "node:assert/strict";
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
const ROOTS = { id: "client-roots", level: "ok", message: "no client worktree root points at the Calmer root" };

test("doctorChecks prints nothing when the machine has no home", () => {
  assert.deepEqual(doctorChecks(portsOf(execOf(), { home: null })), []);
});

test("doctorChecks leaves out the origin line while git is not recorded or cannot answer", () => {
  assert.deepEqual(doctorChecks(portsOf(execOf({ refuse: true }))), [ROOTS]);
  assert.deepEqual(doctorChecks(portsOf(execOf({ status: 1 }))), [ROOTS]);
});

test("doctorChecks reads the origin from the common config, or warns when the worktree config overrides it", () => {
  assert.deepEqual(doctorChecks(portsOf(execOf({ stdout: "file:/repo/.git/config\thttps://github.com/acme/widgets.git\n" }))), [SAME, ROOTS]);
  const warned = doctorChecks(portsOf(execOf({ stdout: "file:/repo/.git/config.worktree\thttps://github.com/acme/other.git\n" })));
  assert.deepEqual(warned[0], { id: "worktree-origin", level: "warn", message: "this worktree overrides remote.origin.url through extensions.worktreeConfig, so it differs from the common config" });
});

test("doctorChecks warns for a client root that holds the Calmer root, and gives the snippets as an ok line", () => {
  const lines = doctorChecks(portsOf(execOf({ refuse: true }), { env: { OMP_WORKTREE_DIR: "/h/.calmer/worktrees" }, identity: IDENTITY }));
  assert.deepEqual(lines.map((line) => [line.id, line.level]), [["client-roots", "warn"], ["client-snippets", "ok"]]);
  assert.match(lines[0].message, /^OMP_WORKTREE_DIR is \/h\/.calmer\/worktrees, which is the Calmer worktrees root/);
  assert.match(lines[1].message, /^Claude additionalDirectories entry: .*; Codex line: writable_roots = \[/);
  assert.deepEqual(Object.keys(lines[1]), ["id", "level", "message"]);
});
