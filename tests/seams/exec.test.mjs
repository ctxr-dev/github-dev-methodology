import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { ALLOWED_TOOLS, ExecRefused, UNKNOWN_CLIENT, cleanPath, createExec } from "../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { tmpDir, writeFiles } from "./lib/tmp.mjs";

function stubHome(t, tools) {
  const home = tmpDir(t);
  const bin = join(home, "bin");
  mkdirSync(bin);
  const record = {};
  for (const [name, script] of Object.entries(tools)) {
    const path = join(bin, name);
    writeFileSync(path, `#!/bin/sh\n${script}\n`);
    chmodSync(path, 0o755);
    record[name] = path;
  }
  writeFiles(home, { "state/tool-paths": JSON.stringify(record) });
  return { home, record };
}

const SAFE_PATH = "/usr/bin:/bin";

test("only git, gh and ps are runnable", (t) => {
  assert.deepEqual([...ALLOWED_TOOLS], ["git", "gh", "ps"]);
  const { home } = stubHome(t, { git: "echo recorded" });
  const exec = createExec({ home, env: { PATH: SAFE_PATH } });
  assert.throws(() => exec.run("node", ["-v"]), (error) => error instanceof ExecRefused && /not a program that calmer runs/.test(error.message));
});

test("a git planted in a bin folder below the repo is never run, the recorded git is", (t) => {
  const { home } = stubHome(t, { git: "echo recorded-git" });
  const repo = tmpDir(t, "repo-");
  mkdirSync(join(repo, "bin"));
  writeFileSync(join(repo, "bin/git"), `#!/bin/sh\ntouch ${join(repo, "planted-ran")}\necho planted\n`);
  chmodSync(join(repo, "bin/git"), 0o755);
  const exec = createExec({ home, roots: [repo], env: { PATH: `${join(repo, "bin")}:./bin:${SAFE_PATH}` } });
  const result = exec.run("git", ["status"]);
  assert.equal(result.stdout.trim(), "recorded-git");
  assert.equal(existsSync(join(repo, "planted-ran")), false);
});

test("a missing, unreadable or non-executable record makes the seam refuse", (t) => {
  const missing = createExec({ home: tmpDir(t), env: { PATH: SAFE_PATH } });
  assert.throws(() => missing.run("gh", []), /no readable record of gh/);
  const { home, record } = stubHome(t, { git: "echo x" });
  const exec = createExec({ home, env: { PATH: SAFE_PATH } });
  assert.throws(() => exec.run("gh", []), /no recorded gh/);
  chmodSync(record.git, 0o644);
  assert.throws(() => exec.run("git", []), /missing or not executable/);
});

test("M29: a relative record is refused as no recorded program, even when its file exists below the working directory", (t) => {
  const { home, record } = stubHome(t, { git: "echo relative-git" });
  writeFiles(home, { "state/tool-paths": JSON.stringify({ git: relative(process.cwd(), record.git) }) });
  const exec = createExec({ home, env: { PATH: SAFE_PATH } });
  assert.throws(() => exec.run("git", []), (error) => error instanceof ExecRefused && /there is no recorded git/.test(error.message));
});

test("M29: a directory recorded for a program is refused as missing or not executable", (t) => {
  const { home } = stubHome(t, { git: "echo x" });
  const directory = join(home, "recorded-as-directory");
  mkdirSync(directory);
  writeFiles(home, { "state/tool-paths": JSON.stringify({ git: directory }) });
  const exec = createExec({ home, env: { PATH: SAFE_PATH } });
  assert.throws(() => exec.run("git", []), (error) => error instanceof ExecRefused && /missing or not executable/.test(error.message));
});

test("a child is always piped and a request to inherit is refused", (t) => {
  const { home } = stubHome(t, { git: "echo out; echo err >&2; exit 3" });
  const exec = createExec({ home, env: { PATH: SAFE_PATH } });
  assert.throws(() => exec.run("git", [], { stdio: "inherit" }), /always piped/);
  assert.throws(() => exec.run("git", [], { stdio: ["inherit", "pipe", "pipe"] }), ExecRefused);
  const piped = exec.run("git", []);
  assert.deepEqual([piped.status, piped.stdout.trim(), piped.stderr.trim()], [3, "out", "err"]);
});

test("cleanPath drops relative entries and entries below the repo, a worktree or the temp folder", (t) => {
  const repo = tmpDir(t, "repo-");
  const worktree = tmpDir(t, "wt-");
  const cleaned = cleanPath(`bin:./x::${join(repo, "node_modules/.bin")}:${worktree}:/usr/bin:/bin`, { roots: [repo, worktree] });
  assert.equal(cleaned, "/usr/bin:/bin");
});

test("execStream hands chunks over and resolves with the status of the child", async (t) => {
  const { home } = stubHome(t, { git: "echo hello; exit 1", gh: "echo fine" });
  const exec = createExec({ home, env: { PATH: SAFE_PATH } });
  const chunks = [];
  assert.deepEqual(await exec.execStream("git", [], { onChunk: (chunk) => chunks.push(String(chunk)) }), { status: 1, stopped: false });
  assert.equal(chunks.join(""), "hello\n");
  assert.deepEqual(await exec.execStream("gh", [], { onChunk: () => {} }), { status: 0, stopped: false });
});

test("a caller stops a child that prints 50 MB and the call resolves with stopped true", { timeout: 60000 }, async (t) => {
  const { home } = stubHome(t, { git: "head -c 52428800 /dev/zero | tr '\\0' 'a'" });
  const exec = createExec({ home, env: { PATH: SAFE_PATH } });
  const controller = new AbortController();
  let seen = 0;
  const outcome = await exec.execStream("git", [], {
    signal: controller.signal,
    onChunk: (chunk) => {
      seen += chunk.length;
      if (seen > 1024 * 1024) controller.abort();
    },
  });
  assert.equal(outcome.stopped, true);
  assert.ok(seen < 50 * 1024 * 1024, `read ${seen} bytes`);
});

test("execStream with no record resolves with a refusal and never throws", async (t) => {
  const exec = createExec({ home: tmpDir(t), env: { PATH: SAFE_PATH } });
  const outcome = await exec.execStream("git", [], { onChunk: () => {} });
  assert.equal(outcome.status, null);
  assert.equal(outcome.stopped, false);
  assert.match(outcome.refused, /no readable record of git/);
});

const PS_TABLE = [
  'case "$4" in',
  '100) echo "   50 node";;',
  '50) echo "   20 -zsh";;',
  '20) echo "    1 /opt/bin/claude";;',
  '7) echo "    1 launchd";;',
  '*) exit 1;;',
  "esac",
].join("\n");

test("clientAncestor walks the ancestors with the recorded ps and returns the first client", (t) => {
  const { home } = stubHome(t, { ps: PS_TABLE });
  const exec = createExec({ home, env: { PATH: SAFE_PATH } });
  assert.equal(exec.clientAncestor({ start: 100 }), "claude");
  assert.equal(exec.clientAncestor({ start: 20 }), "claude");
  assert.equal(exec.clientAncestor({ start: 7 }), null);
});

test("a failed ps is the safe side: a client is assumed above", (t) => {
  const none = createExec({ home: tmpDir(t), env: { PATH: SAFE_PATH } });
  assert.equal(none.clientAncestor({ start: 100 }), UNKNOWN_CLIENT);
  const { home, record } = stubHome(t, { ps: PS_TABLE });
  const exec = createExec({ home, env: { PATH: SAFE_PATH } });
  assert.equal(exec.clientAncestor({ start: 999 }), UNKNOWN_CLIENT);
  chmodSync(record.ps, 0o644);
  assert.equal(exec.clientAncestor({ start: 100 }), UNKNOWN_CLIENT);
});
