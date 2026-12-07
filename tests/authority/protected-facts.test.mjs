import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import { isAbsolute, join } from "node:path";
import { test } from "node:test";
import { tmpDir, writeFiles } from "../seams/lib/tmp.mjs";
import { accountHomeOf, gitDirsOf, loadProtectedFacts } from "../../plugins/calmer/skills/calmer/scripts/core/authority/protected-facts.mjs";

const machine = (t, files = {}) => {
  const root = tmpDir(t);
  const account = join(root, "acct");
  mkdirSync(account);
  writeFiles(root, files);
  return { root, account };
};

test("the sentinel names the Calmer home and a missing or broken sentinel falls back to the default home", (t) => {
  const { root, account } = machine(t);
  assert.equal(loadProtectedFacts({ account, env: {} }).calmerHome, join(account, ".calmer"));
  writeFiles(root, { "acct/.calmer.configured": `${root}/elsewhere\n` });
  const facts = loadProtectedFacts({ account, env: {} });
  assert.equal(facts.calmerHome, join(root, "elsewhere"));
  assert.equal(facts.records.sentinel, "ok");
  writeFileSync(join(account, ".calmer.configured"), "not absolute\n");
  const broken = loadProtectedFacts({ account, env: {} });
  assert.equal(broken.calmerHome, join(account, ".calmer"));
  assert.equal(broken.records.sentinel, "invalid");
});

test("the recorded node, git, gh and ps and the git config files are loaded from the state folder", (t) => {
  const { account } = machine(t);
  writeFiles(account, {
    ".calmer.configured": `${account}/.calmer\n`,
    ".calmer/state/node-path": "/opt/node/bin/node\n",
    ".calmer/state/tool-paths": JSON.stringify({ git: "/usr/bin/git", gh: "/usr/bin/gh", ps: "/bin/ps", other: "/x", rel: "y" }),
    ".calmer/state/git-config-files": JSON.stringify({ v: 2, files: ["/etc/gitconfig", `${account}/.gitconfig`] }),
  });
  const facts = loadProtectedFacts({ account, env: {} });
  assert.deepEqual(facts.recordedTools, ["/opt/node/bin/node", "/usr/bin/git", "/usr/bin/gh", "/bin/ps"]);
  assert.deepEqual(facts.gitConfigFiles, ["/etc/gitconfig", `${account}/.gitconfig`]);
  assert.deepEqual([facts.records.nodePath, facts.records.toolPaths, facts.records.gitConfigFiles], ["ok", "ok", "ok"]);
});

test("a missing, unreadable or wrong record adds nothing, says so, and is never moved or rewritten", (t) => {
  const { account } = machine(t);
  const facts = loadProtectedFacts({ account, env: {} });
  assert.deepEqual([facts.recordedTools, facts.gitConfigFiles], [[], []]);
  assert.deepEqual([facts.records.nodePath, facts.records.toolPaths, facts.records.gitConfigFiles], ["missing", "missing", "missing"]);
  writeFiles(account, {
    ".calmer/state/node-path": "relative/node\n",
    ".calmer/state/tool-paths": "{not json",
    ".calmer/state/git-config-files": JSON.stringify({ v: 2, files: ["relative"] }),
  });
  const broken = loadProtectedFacts({ account, env: {} });
  assert.deepEqual([broken.recordedTools, broken.gitConfigFiles], [[], []]);
  assert.deepEqual([broken.records.nodePath, broken.records.toolPaths, broken.records.gitConfigFiles], ["unreadable", "unreadable", "unreadable"]);
  assert.equal(readFileSync(join(account, ".calmer/state/tool-paths"), "utf8"), "{not json");
  assert.deepEqual(readFileSync(join(account, ".calmer/state/node-path"), "utf8"), "relative/node\n");
});

test("the OMP marketplaces name their catalogs and the folders of directory marketplaces, on every OMP root", (t) => {
  const { root, account } = machine(t);
  const registry = (catalog, source, type) => JSON.stringify({ version: 1, marketplaces: [{ name: "m", sourceType: type, sourceUri: source, catalogPath: catalog }] });
  writeFiles(root, {
    "acct/.omp/marketplaces.json": registry(`${root}/cat/a.json`, `${root}/src/a`, "local"),
    "acct/pi/marketplaces.json": registry(`${root}/cat/b.json`, "owner/repo", "github"),
  });
  const facts = loadProtectedFacts({ account, env: { PI_CONFIG_DIR: "pi" } });
  assert.deepEqual(facts.ompCatalogs.sort(), [`${root}/cat/a.json`, `${root}/cat/b.json`]);
  assert.deepEqual(facts.ompSources, [`${root}/src/a`]);
  assert.equal(facts.records.ompMarketplaces, "ok");
  assert.equal(loadProtectedFacts({ account, env: {} }).ompCatalogs.length, 1);
});

test("the git directories are found from the working folder, for a plain repository and a linked worktree", (t) => {
  const { root } = machine(t);
  writeFiles(root, {
    "repo/.git/HEAD": "ref: refs/heads/x\n",
    "repo/.git/worktrees/wt/commondir": "../..\n",
    "wt/.git": `gitdir: ${join(root, "repo/.git/worktrees/wt")}\n`,
    "repo/src/deep/a.txt": "x",
    "wt/src/b.txt": "x",
  });
  assert.deepEqual(gitDirsOf(join(root, "repo/src/deep")), [join(root, "repo/.git")]);
  assert.deepEqual(gitDirsOf(join(root, "wt/src")), [join(root, "repo/.git/worktrees/wt"), join(root, "repo/.git")]);
  assert.deepEqual(gitDirsOf(join(root, "acct")), []);
  assert.deepEqual(gitDirsOf(null), []);
  assert.deepEqual(gitDirsOf("relative"), []);
});

test("the facts carry the account, the environment, the cwd's git directories and the realpath port", (t) => {
  const { root, account } = machine(t, { "repo/.git/HEAD": "x" });
  const realpath = (path) => path;
  const env = { CLAUDE_CONFIG_DIR: "/tmp/c" };
  const facts = loadProtectedFacts({ account, env, cwd: join(root, "repo"), realpath });
  assert.equal(facts.account, account);
  assert.equal(facts.env, env);
  assert.equal(facts.realpath, realpath);
  assert.deepEqual(facts.gitDirs, [join(root, "repo/.git")]);
});

test("the account database answers for the current user and for a user of the passwd file, and not for a stranger", () => {
  const homeOf = accountHomeOf("/Users/me");
  assert.equal(homeOf(userInfo().username), "/Users/me");
  assert.equal(homeOf("no-such-user-for-calmer-tests"), null);
  const root = homeOf("root");
  assert.ok(root === null || isAbsolute(root));
});

test("D837: the worktrees roots are the recorded root and the folder inside the home, and a broken record leaves the folder inside the home alone", (t) => {
  const { root, account } = machine(t);
  const inHome = join(account, ".calmer", "worktrees");
  const recorded = join(root, "visible", "Calmer", "worktrees");
  assert.deepEqual(loadProtectedFacts({ account, env: {} }).worktreeRoots, [inHome]);
  writeFiles(root, { "acct/.calmer/config.json": JSON.stringify({ set: { "worktrees.root": recorded } }) });
  assert.deepEqual(loadProtectedFacts({ account, env: {} }).worktreeRoots, [recorded, inHome]);
  writeFiles(root, { "acct/.calmer/config.json": "{" });
  assert.deepEqual(loadProtectedFacts({ account, env: {} }).worktreeRoots, [inHome]);
});
