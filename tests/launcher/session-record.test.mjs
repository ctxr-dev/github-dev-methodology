import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { sharedAtomicOf } from "../../plugins/calmer/skills/calmer/scripts/clients/probe.mjs";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { hookSwitches } from "../../plugins/calmer/skills/calmer/scripts/clients/switches.mjs";
import { gitConfigRecordPath, loadGitConfigRecord } from "../../plugins/calmer/skills/calmer/scripts/core/authority/git-config-record.mjs";
import { IDENTITY, homeWithMerge } from "./lib/scoped-home.mjs";

const SYSTEM = "/etc/calmer-test-gitconfig";

async function setUpHome(t, { ready = true } = {}) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "calmer-record-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  if (ready) await homeWithMerge(home, "ask");
  writeFileSync(join(home, ".gitconfig"), "");
  return home;
}

function gitReporting(home, { include = "inc.gitconfig", refuse = false } = {}) {
  const calls = [];
  const answers = {
    "var GIT_CONFIG_SYSTEM": SYSTEM,
    "var GIT_CONFIG_GLOBAL": `${join(home, ".gitconfig")}\n${join(home, ".config", "git", "config")}`,
    "config --list --show-origin": `file:${join(home, ".gitconfig")}\tuser.name=a`,
  };
  const run = (tool, args, options = {}) => {
    calls.push({ tool, args, options });
    if (refuse) throw Object.assign(new Error("git is not recorded"), { name: "ExecRefused" });
    const key = args.join(" ");
    if (answers[key] !== undefined) return { status: 0, stdout: `${answers[key]}\n`, stderr: "" };
    if (args[0] === "config" && args[1] === "--file" && args[2] === join(home, ".gitconfig")) return { status: 0, stdout: `include.path ${include}\n`, stderr: "" };
    return { status: 1, stdout: "", stderr: "" };
  };
  return { run, calls };
}

const expectedFiles = (home) => [SYSTEM, join(home, ".gitconfig"), join(home, ".config", "git", "config"), join(home, "inc.gitconfig")].sort();

function countingAtomic(writes) {
  const real = sharedAtomicOf();
  return { ...real, writeKind: (kind, ...rest) => (writes.push(kind), real.writeKind(kind, ...rest)) };
}

async function startSession(home, client, exec, atomic = sharedAtomicOf()) {
  const ports = { account: home, home, identity: IDENTITY, now: () => Date.UTC(2026, 11, 1), switches: hookSwitches({ home }), script: "/p/scripts/calmer.mjs", exec, atomic };
  return runHook({ client, event: "SessionStart", payload: { session_id: "s1", cwd: home }, env: {}, ports });
}

const recordOf = (home) => loadGitConfigRecord({ atomic: sharedAtomicOf(), home });

for (const client of ["claude", "codex", "omp"]) {
  test(`SessionStart on ${client} records the config files that git reads, includes followed`, async (t) => {
    const home = await setUpHome(t);
    assert.equal(recordOf(home).status, "missing");
    await startSession(home, client, gitReporting(home));
    const record = recordOf(home);
    assert.equal(record.status, "ok");
    assert.deepEqual(record.files, expectedFiles(home));
  });
}

test("SessionStart leaves a record that matches git alone and does not write it again", async (t) => {
  const home = await setUpHome(t);
  const writes = [];
  await startSession(home, "claude", gitReporting(home), countingAtomic(writes));
  const before = writes.filter((kind) => kind === "git-config-files").length;
  assert.equal(before, 1);
  await startSession(home, "claude", gitReporting(home), countingAtomic(writes));
  assert.equal(writes.filter((kind) => kind === "git-config-files").length, before);
});

test("SessionStart replaces a record that differs from what git reports now", async (t) => {
  const home = await setUpHome(t);
  await startSession(home, "claude", gitReporting(home));
  await startSession(home, "claude", gitReporting(home, { include: "other.gitconfig" }));
  assert.deepEqual(recordOf(home).files, [SYSTEM, join(home, ".gitconfig"), join(home, ".config", "git", "config"), join(home, "other.gitconfig")].sort());
});

test("SessionStart replaces a record file that cannot be read", async (t) => {
  const home = await setUpHome(t);
  await startSession(home, "claude", gitReporting(home));
  writeFileSync(gitConfigRecordPath(home), "not json\n");
  assert.equal(recordOf(home).status, "unreadable");
  await startSession(home, "claude", gitReporting(home));
  assert.deepEqual(recordOf(home).files, expectedFiles(home));
});

test("SessionStart without a usable git writes no record and still answers", async (t) => {
  const home = await setUpHome(t);
  const answer = await startSession(home, "claude", gitReporting(home, { refuse: true }));
  assert.equal(recordOf(home).status, "missing");
  assert.equal(typeof answer.out, "object");
});

test("SessionStart writes no record when git reports no file", async (t) => {
  const home = await setUpHome(t);
  const silent = { run: () => ({ status: 1, stdout: "", stderr: "" }) };
  await startSession(home, "claude", silent);
  assert.equal(recordOf(home).status, "missing");
});

test("SessionStart writes no record for a home that is not set up", async (t) => {
  const home = await setUpHome(t, { ready: false });
  await startSession(home, "claude", gitReporting(home));
  assert.equal(recordOf(home).status, "missing");
});

test("every git call of the record step carries a positive time limit and the session folder", async (t) => {
  const home = await setUpHome(t);
  const git = gitReporting(home);
  await startSession(home, "claude", git);
  const mine = git.calls.filter((call) => ["var", "config"].includes(call.args[0]));
  assert.ok(mine.length >= 3);
  for (const call of mine) {
    assert.equal(call.tool, "git");
    assert.ok(Number.isFinite(call.options.timeout) && call.options.timeout > 0, call.args.join(" "));
    assert.equal(call.options.cwd, home);
  }
});

test("a record written at session start is the same file that the protected set reads", async (t) => {
  const home = await setUpHome(t);
  await startSession(home, "claude", gitReporting(home));
  const stored = JSON.parse(readFileSync(gitConfigRecordPath(home), "utf8"));
  assert.deepEqual(stored.files, expectedFiles(home));
});
