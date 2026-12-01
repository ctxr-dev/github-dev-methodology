import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { MAX_INCLUDE_DEPTH, RECORD_KIND, collectGitConfigFiles, compareGitConfigRecord, gitConfigRecordPath, loadGitConfigRecord, recordedConfigFiles, writeGitConfigRecord } from "../../plugins/calmer/skills/calmer/scripts/core/authority/git-config-record.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { SKILL_DIR } from "../seams/lib/tmp.mjs";

const made = [];
const tmp = () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "calmer-gcr-")));
  made.push(dir);
  return dir;
};
after(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const KEY = "^include(if\\..*)?\\.path$";
const includeKey = (path) => ["config", "--file", path, "--get-regexp", KEY].join(" ");
const ok = (stdout) => ({ status: 0, stdout });
const scripted = (table, calls = []) => (args) => {
  calls.push(args.join(" "));
  return table[args.join(" ")] ?? { status: 1, stdout: "" };
};
const atomicOf = () => createFsAtomic({ sinks: loadSinks(join(SKILL_DIR, "assets/sinks")), masker: seededMasker() });

test("the seeds are the system file, the global files and every file origin, resolved against the working folder", () => {
  const git = scripted({
    "var GIT_CONFIG_SYSTEM": ok("/etc/gitconfig\n"),
    "var GIT_CONFIG_GLOBAL": ok("/h/.config/git/config\n/h/.gitconfig\n"),
    "config --list --show-origin": ok("file:/etc/gitconfig\tcredential.helper=x\nfile:/h/.gitconfig\tuser.name=a\nfile:.git/config\tcore.bare=false\ncommand line:\tcore.pager=cat\nstandard input:\ta.b=c\nblob:abc\tx.y=z\n"),
  });
  const files = collectGitConfigFiles({ git, cwd: "/repo", account: "/h", exists: () => false });
  assert.deepEqual(files, ["/etc/gitconfig", "/h/.config/git/config", "/h/.gitconfig", "/repo/.git/config"]);
});

test("every include path and includeIf path is added, whatever its condition, in home, relative and nested forms", () => {
  const git = scripted({
    "var GIT_CONFIG_GLOBAL": ok("/h/.gitconfig\n"),
    [includeKey("/h/.gitconfig")]: ok("include.path ~/.gitconfig-inc\nincludeif.gitdir:~/work/.path ~/.gitconfig-work\nincludeif.gitdir:/other/.path rel-inc\n"),
    [includeKey("/h/.gitconfig-inc")]: ok("include.path nested/deeper\n"),
  });
  const present = new Set(["/h/.gitconfig", "/h/.gitconfig-inc"]);
  const files = collectGitConfigFiles({ git, cwd: "/repo", account: "/h", exists: (path) => present.has(path) });
  assert.deepEqual(files, ["/h/.gitconfig", "/h/.gitconfig-inc", "/h/.gitconfig-work", "/h/nested/deeper", "/h/rel-inc"]);
});

test("a target that does not exist is listed and never read", () => {
  const calls = [];
  const git = scripted({ "var GIT_CONFIG_GLOBAL": ok("/h/.gitconfig\n"), [includeKey("/h/.gitconfig")]: ok("include.path ~/.gone\n") }, calls);
  const files = collectGitConfigFiles({ git, cwd: "/repo", account: "/h", exists: (path) => path === "/h/.gitconfig" });
  assert.deepEqual(files, ["/h/.gitconfig", "/h/.gone"]);
  assert.ok(!calls.includes(includeKey("/h/.gone")));
});

test("a cycle ends, and a chain stops at the depth that git itself allows", () => {
  const cycle = scripted({ "var GIT_CONFIG_GLOBAL": ok("/h/a\n"), [includeKey("/h/a")]: ok("include.path b\n"), [includeKey("/h/b")]: ok("include.path a\n") });
  assert.deepEqual(collectGitConfigFiles({ git: cycle, cwd: "/", account: "/h", exists: () => true }), ["/h/a", "/h/b"]);
  const table = { "var GIT_CONFIG_GLOBAL": ok("/h/f0\n") };
  for (let at = 0; at < 20; at += 1) table[includeKey("/h/f" + at)] = ok("include.path f" + (at + 1) + "\n");
  const chain = collectGitConfigFiles({ git: scripted(table), cwd: "/", account: "/h", exists: () => true });
  assert.equal(chain.length, MAX_INCLUDE_DEPTH + 1);
});

test("a git that fails adds nothing and throws nothing", () => {
  const files = collectGitConfigFiles({ git: () => ({ status: 128, stdout: "fatal: x" }), cwd: "/repo", account: "/h", exists: () => true });
  assert.deepEqual(files, []);
});

test("the one writer stores the record through the sink and the loader reads it back", async () => {
  const home = tmp();
  const atomic = atomicOf();
  const git = scripted({ "var GIT_CONFIG_GLOBAL": ok("/h/.gitconfig\n") });
  const written = await writeGitConfigRecord({ atomic, home, git, cwd: "/repo", account: "/h", exists: () => false });
  assert.equal(written.path, join(home, "state", RECORD_KIND));
  assert.equal(gitConfigRecordPath(home), written.path);
  assert.deepEqual(loadGitConfigRecord({ atomic, home }), { status: "ok", files: ["/h/.gitconfig"] });
});

test("a missing record, a corrupt record and a record with a relative path add nothing", async () => {
  const home = tmp();
  const atomic = atomicOf();
  assert.deepEqual(loadGitConfigRecord({ atomic, home }), { status: "missing", files: [] });
  mkdirSync(join(home, "state"), { recursive: true });
  writeFileSync(gitConfigRecordPath(home), "{not json");
  assert.deepEqual(loadGitConfigRecord({ atomic, home }), { status: "unreadable", files: [] });
  await atomic.writeKind(RECORD_KIND, gitConfigRecordPath(home), { v: 2, files: ["relative/path"] });
  assert.deepEqual(loadGitConfigRecord({ atomic, home }), { status: "unreadable", files: [] });
  assert.deepEqual(recordedConfigFiles(loadGitConfigRecord({ atomic, home })), []);
});

test("the comparison names what is new and what is gone and is never the same without a good record", () => {
  const record = { status: "ok", files: ["/a", "/b"] };
  assert.deepEqual(compareGitConfigRecord(record, ["/a", "/c"]), { same: false, added: ["/c"], removed: ["/b"] });
  assert.equal(compareGitConfigRecord(record, ["/a", "/b"]).same, true);
  assert.equal(compareGitConfigRecord({ status: "missing", files: [] }, []).same, false);
  assert.deepEqual(recordedConfigFiles(record), ["/a", "/b"]);
});

test("with the real git, a conditional include for another folder and a nested include are recorded", () => {
  const root = tmp();
  const account = join(root, "home");
  const repo = join(root, "repo");
  mkdirSync(account);
  mkdirSync(repo);
  writeFileSync(join(account, ".gitconfig"), "[user]\n\tname = T\n[include]\n\tpath = ~/.gitconfig-inc\n[includeIf \"gitdir:~/work/\"]\n\tpath = ~/.gitconfig-other\n");
  writeFileSync(join(account, ".gitconfig-inc"), "[core]\n\teditor = vi\n[include]\n\tpath = nested-inc\n");
  writeFileSync(join(account, ".gitconfig-other"), "[core]\n\thooksPath = /tmp/h\n");
  writeFileSync(join(account, "nested-inc"), "[a]\n\tb = 1\n");
  const env = { ...process.env, HOME: account, XDG_CONFIG_HOME: "" };
  for (const name of Object.keys(env)) if (name.startsWith("GIT_")) delete env[name];
  env.GIT_CONFIG_SYSTEM = join(root, "system");
  const git = (args, cwd) => {
    const done = spawnSync("git", args, { cwd, env, encoding: "utf8" });
    return { status: done.status, stdout: done.stdout ?? "" };
  };
  assert.equal(git(["init", "-q", "."], repo).status, 0);
  const files = collectGitConfigFiles({ git, cwd: repo, account, exists: existsSync });
  for (const name of [".gitconfig", ".gitconfig-inc", ".gitconfig-other", "nested-inc", ".config/git/config"]) assert.ok(files.includes(join(account, name)), name);
  assert.ok(files.includes(join(root, "system")));
  assert.ok(files.includes(join(repo, ".git/config")));
});
