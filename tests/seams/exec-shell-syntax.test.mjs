import assert from "node:assert/strict";
import { chmodSync, existsSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ALLOWED_TOOLS, ExecRefused, SHELL, createExec } from "../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { tmpDir } from "./lib/tmp.mjs";

const SAFE_PATH = "/usr/bin:/bin";
const execIn = (t, extra = {}) => createExec({ home: tmpDir(t), env: { PATH: SAFE_PATH, SECRET_SETTING: "do-not-pass", ...extra } });

function script(t, text, name = "launcher.sh") {
  const dir = tmpDir(t, "syntax-");
  const path = join(dir, name);
  writeFileSync(path, text);
  chmodSync(path, 0o755);
  return { dir, path };
}

test("a valid script parses and the answer is ok with no message", (t) => {
  const { path } = script(t, "#!/bin/sh\nset -eu\nif [ -n \"$HOME\" ]; then\n  echo fine\nfi\n");
  assert.deepEqual(execIn(t).shellSyntax(path), { ok: true, message: "" });
});

test("a syntax error is not ok and carries the message of the shell", (t) => {
  const { path } = script(t, "#!/bin/sh\nif true; then\n  echo unfinished\n");
  const answer = execIn(t).shellSyntax(path);
  assert.equal(answer.ok, false);
  assert.match(answer.message, /error|unexpected|end of file/i);
});

test("the script is parsed and never run: a script that would write a marker leaves none", (t) => {
  const dir = tmpDir(t, "syntax-marker-");
  const valid = join(dir, "valid.sh");
  const broken = join(dir, "broken.sh");
  writeFileSync(valid, `#!/bin/sh\ntouch ${join(dir, "ran-valid")}\n`);
  writeFileSync(broken, `#!/bin/sh\ntouch ${join(dir, "ran-broken")}\nfi\n`);
  for (const path of [valid, broken]) chmodSync(path, 0o755);
  const exec = execIn(t);
  assert.deepEqual(exec.shellSyntax(valid), { ok: true, message: "" });
  assert.equal(exec.shellSyntax(broken).ok, false);
  assert.equal(existsSync(join(dir, "ran-valid")), false);
  assert.equal(existsSync(join(dir, "ran-broken")), false);
});

test("a relative path, a missing path, a folder and a non-string are refused", (t) => {
  const { dir, path } = script(t, "#!/bin/sh\n:\n");
  const exec = execIn(t);
  for (const bad of ["launcher.sh", "./launcher.sh", "../x/launcher.sh", "", undefined, null, 7]) {
    assert.throws(() => exec.shellSyntax(bad), (error) => error instanceof ExecRefused && /absolute path/.test(error.message), String(bad));
  }
  assert.throws(() => exec.shellSyntax(join(dir, "missing.sh")), (error) => error instanceof ExecRefused && /is not a file/.test(error.message));
  assert.throws(() => exec.shellSyntax(dir), (error) => error instanceof ExecRefused && /is not a file/.test(error.message));
  assert.equal(exec.shellSyntax(path).ok, true);
});

test("the shell is fixed: exactly /bin/sh -n <absolute path>, no shell, a closed stdin, piped output, a timeout and the PATH only", (t) => {
  const calls = [];
  const exec = createExec({ home: tmpDir(t), env: { PATH: `./bin:${SAFE_PATH}`, TOKEN: "secret", HOME: "/h" }, spawnSyncImpl: (...args) => (calls.push(args), { status: 0, stdout: "", stderr: "" }) });
  const { path } = script(t, "#!/bin/sh\n:\n");
  assert.deepEqual(exec.shellSyntax(path), { ok: true, message: "" });
  assert.equal(calls.length, 1);
  const [command, args, options] = calls[0];
  assert.equal(SHELL, "/bin/sh");
  assert.equal(command, SHELL);
  assert.deepEqual(args, ["-n", path]);
  assert.deepEqual(Object.keys(options.env), ["PATH"]);
  assert.equal(options.env.PATH, SAFE_PATH);
  assert.notEqual(options.shell, true);
  assert.equal(options.stdio[0], "ignore");
  assert.deepEqual(options.stdio.slice(1), ["pipe", "pipe"]);
  assert.equal(Number.isInteger(options.timeout) && options.timeout > 0, true);
});

test("a shell that cannot start or that times out is a not-ok answer with a message, never a throw", (t) => {
  const { path } = script(t, "#!/bin/sh\n:\n");
  const home = tmpDir(t);
  const failing = (error) => createExec({ home, env: { PATH: SAFE_PATH }, spawnSyncImpl: () => ({ status: null, signal: null, stdout: "", stderr: "", error }) });
  const timedOut = failing(Object.assign(new Error("spawnSync /bin/sh ETIMEDOUT"), { code: "ETIMEDOUT" })).shellSyntax(path);
  assert.deepEqual([timedOut.ok, /ETIMEDOUT/.test(timedOut.message)], [false, true]);
  const missing = failing(Object.assign(new Error("spawnSync /bin/sh ENOENT"), { code: "ENOENT" })).shellSyntax(path);
  assert.deepEqual([missing.ok, /ENOENT/.test(missing.message)], [false, true]);
  const silent = createExec({ home, env: { PATH: SAFE_PATH }, spawnSyncImpl: () => ({ status: 2, stdout: "", stderr: "  \n" }) }).shellSyntax(path);
  assert.equal(silent.ok, false);
  assert.notEqual(silent.message, "");
});

test("a symlink to a script is parsed like the script, and the allowed programs did not widen", (t) => {
  const { dir, path } = script(t, "#!/bin/sh\n:\n");
  symlinkSync(path, join(dir, "link.sh"));
  assert.equal(execIn(t).shellSyntax(join(dir, "link.sh")).ok, true);
  assert.deepEqual([...ALLOWED_TOOLS], ["git", "gh", "ps"]);
});
