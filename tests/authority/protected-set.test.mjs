import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { SKILL_DIR } from "../seams/lib/tmp.mjs";
import { loadGuardData } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-data.mjs";
import { splitComponents } from "../../plugins/calmer/skills/calmer/scripts/core/authority/path-glob.mjs";
import { compileProtectedSet, literalMatches, patternMatches } from "../../plugins/calmer/skills/calmer/scripts/core/authority/protected-set.mjs";
import { createPhysical } from "../../plugins/calmer/skills/calmer/scripts/core/authority/resolve-path.mjs";

const { protectedPaths } = loadGuardData(join(SKILL_DIR, "assets/guard"));

const baseFacts = (extra = {}) => ({
  account: "/h", calmerHome: "/h/.calmer", env: {}, recordedTools: [], gitConfigFiles: [], ompCatalogs: [], ompSources: [], gitDirs: ["/h/work/repo/.git"], worktreeRoots: ["/h/Calmer/worktrees", "/h/.calmer/worktrees"], realpath: (path) => path, ...extra,
});

const setOf = (extra) => {
  const facts = baseFacts(extra);
  return compileProtectedSet(protectedPaths, facts, createPhysical(facts.realpath));
};

const ids = (matches) => matches.map((match) => `${match.id}:${match.how}`).sort();
const at = (set, path) => ids(literalMatches(set, splitComponents(path)));
const glob = (set, pattern) => ids(patternMatches(set, [splitComponents(pattern)]));

test("the home, its sentinel, the switch file and the state folder are told apart", () => {
  const set = setOf();
  assert.deepEqual(at(set, "/h/.calmer/config.json"), ["calmer-home:below"]);
  assert.deepEqual(at(set, "/h/.calmer"), ["calmer-home:root"]);
  assert.deepEqual(at(set, "/h/.calmer/state"), ["calmer-home:below", "state-folder:whole"]);
  assert.deepEqual(at(set, "/h/.calmer/state/switch.json"), ["calmer-home:below", "switch-file:exact"]);
  assert.deepEqual(at(set, "/h/.calmer/state/node-path"), ["calmer-home:below", "recorded-tools:exact"]);
  assert.deepEqual(at(set, "/h/.calmer.configured"), ["sentinel:exact"]);
});

test("near misses of the home and the sentinel are ordinary", () => {
  const set = setOf();
  for (const path of ["/h/.calmer.configured.bak", "/h/work/.calmer", "/h/.calmerx", "/h/work/repo/src/a.ts", "/tmp/x"]) assert.deepEqual(at(set, path), [], path);
});

test("the ancestors of the home are matched exactly and nothing below them is", () => {
  const set = setOf();
  assert.deepEqual(at(set, "/h"), ["home-ancestors:ancestor"]);
  assert.deepEqual(at(set, "/"), ["home-ancestors:ancestor"]);
  assert.deepEqual(at(set, "/h/work"), []);
  const deep = setOf({ account: "/Users/dev", calmerHome: "/Users/dev/.calmer" });
  assert.deepEqual(at(deep, "/Users"), ["home-ancestors:ancestor"]);
  assert.deepEqual(at(deep, "/Users/dev"), ["home-ancestors:ancestor"]);
});

test("a worktree and a managed clone are working files and their fences stay protected", () => {
  const set = setOf();
  const tree = "/h/.calmer/worktrees/github.com/o/r/feat-x";
  assert.deepEqual(at(set, `${tree}/src/a.ts`), []);
  assert.deepEqual(at(set, tree), []);
  assert.deepEqual(at(set, `${tree}/.git`), ["calmer-home:below"]);
  assert.deepEqual(at(set, `${tree}/.claude/settings.local.json`), ["calmer-home:below", "claude-project-settings:exact"]);
  assert.deepEqual(at(set, "/h/.calmer/clones/github.com/o/r"), []);
  assert.deepEqual(at(set, "/h/.calmer/clones/github.com/o/r/src/a.ts"), []);
  assert.deepEqual(at(set, "/h/.calmer/clones/github.com/o/r/.git/config"), ["calmer-home:below"]);
});

test("the folders above a worktree stay protected", () => {
  const set = setOf();
  for (const path of ["/h/.calmer/worktrees/github.com", "/h/.calmer/worktrees/github.com/o/r", "/h/.calmer/clones", "/h/.calmer/clones/github.com/o"]) {
    assert.deepEqual(at(set, path), ["calmer-home:below"], path);
  }
});

test("the folder that holds the working copies is matched as a whole at the recorded root and in the home, and nothing below it is", () => {
  const set = setOf();
  assert.deepEqual(at(set, "/h/.calmer/worktrees"), ["calmer-home:below", "worktrees-root:whole"]);
  assert.deepEqual(at(set, "/h/Calmer/worktrees"), ["worktrees-root:whole"]);
  assert.deepEqual(at(set, "/h/Calmer/worktrees/github.com"), []);
  assert.deepEqual(at(set, "/h/Calmer/worktrees/github.com/o/r/f/.git"), []);
  assert.deepEqual(glob(set, "/h/.calmer/wor*"), ["calmer-home:below", "worktrees-root:whole"]);
  assert.deepEqual(glob(set, "/h/Calmer/wor*"), ["worktrees-root:whole"]);
  assert.deepEqual(glob(set, "/h/Calmer/wrk*"), []);
  assert.deepEqual(at(setOf({ worktreeRoots: ["/h/Other/worktrees"] }), "/h/.calmer/worktrees"), ["calmer-home:below"]);
});

test("project files match by the client's relative path below any folder and never by a bare name", () => {
  const set = setOf();
  assert.deepEqual(at(set, "/h/work/repo/.claude/settings.local.json"), ["claude-project-settings:exact"]);
  assert.deepEqual(at(set, "/h/work/repo/.codex/rules/x.rules"), ["codex-project:exact"]);
  assert.deepEqual(at(set, "/h/work/repo/.codex/config.toml"), ["codex-project:exact"]);
  assert.deepEqual(at(set, "/h/work/repo/.omp/hooks/a.js"), ["omp-project:exact"]);
  assert.deepEqual(at(set, "/h/work/repo/.omp/AGENTS.md"), ["omp-project:exact"]);
  for (const path of ["/h/work/repo/settings.json", "/h/work/repo/.circleci/config.yml", "/h/work/repo/hooks.json", "/h/work/repo/config.toml", "/h/work/repo/.claude/commands/x.md"]) assert.deepEqual(at(set, path), [], path);
});

test("the user files of each client are protected by full path", () => {
  const set = setOf();
  assert.deepEqual(at(set, "/h/.claude/settings.json"), ["claude-project-settings:exact", "claude-user-settings:exact"]);
  assert.deepEqual(at(set, "/h/.claude/settings.local.json"), ["claude-project-settings:exact", "claude-user-settings:exact"]);
  assert.deepEqual(at(set, "/h/.claude/plugins/cache/x/hooks.json"), ["claude-plugin-root:below"]);
  assert.deepEqual(at(set, "/h/.codex/config.toml"), ["codex-project:exact", "codex-user-files:exact"]);
  assert.deepEqual(at(set, "/h/.codex/hooks.json"), ["codex-project:exact", "codex-user-files:exact"]);
  assert.deepEqual(at(set, "/h/.codex/rules/default.rules"), ["codex-project:exact", "codex-rules:below"]);
  assert.deepEqual(at(set, "/h/.codex/.tmp/marketplaces/m/marketplace.json"), ["codex-plugin-root:below"]);
  assert.deepEqual(at(set, "/h/.omp/agent/config.yml"), ["omp-user-config:exact"]);
  assert.deepEqual(at(set, "/h/.omp/agent/AGENTS.md"), ["omp-user-config:exact"]);
  for (const path of ["/h/.omp/agent/extensions/a/b.ts", "/h/.omp/agent/hooks/pre/x.js", "/h/.omp/agent/rules/x.md"]) assert.deepEqual(at(set, path), ["omp-user-tree:below"], path);
  assert.deepEqual(at(set, "/h/.omp/plugins/cache/plugins/a/hooks/pre/x.js"), ["omp-plugin-root:below"]);
  assert.deepEqual(at(set, "/h/.omp/marketplaces.json"), ["omp-catalog:exact", "omp-directory-marketplace:exact", "omp-marketplaces:exact"]);
  for (const path of ["/h/.claude/history.jsonl", "/h/.claude/projects/x.json", "/h/.codex/history.jsonl", "/h/.omp/agent/notes.txt", "/h/.omp/logs/x.log"]) assert.deepEqual(at(set, path), [], path);
});

test("shell startup files, the fish folder and the gh config are protected", () => {
  const set = setOf();
  for (const name of [".zshenv", ".zprofile", ".zshrc", ".zlogin", ".zlogout", ".bashrc", ".bash_profile", ".bash_login", ".profile"]) assert.deepEqual(at(set, `/h/${name}`), ["shell-startup:exact"], name);
  assert.deepEqual(at(set, "/h/.config/fish/conf.d/a.fish"), ["fish-config:below"]);
  for (const name of ["config.yml", "hosts.yml", "state.yml"]) assert.deepEqual(at(set, `/h/.config/gh/${name}`), ["gh-config:below"], name);
  for (const path of ["/h/work/notes.txt", "/h/.config/other/a.fish", "/h/.config/gh-notes.txt"]) assert.deepEqual(at(set, path), [], path);
});

test("the git directory protects refs, hooks, HEAD and config files and nothing else", () => {
  const set = setOf();
  assert.deepEqual(at(set, "/h/work/repo/.git/refs/heads/feature"), ["gitdir-refs:below"]);
  assert.deepEqual(at(set, "/h/work/repo/.git/hooks/post-commit"), ["gitdir-hooks:below"]);
  for (const path of ["config", "packed-refs", "HEAD", "worktrees/w1/config.worktree", "worktrees/w1/HEAD"]) assert.deepEqual(at(set, `/h/work/repo/.git/${path}`), ["gitdir-config-files:exact"], path);
  for (const path of ["modules/sub/HEAD", "modules/sub/config", "modules/a/modules/b/config"]) assert.deepEqual(at(set, `/h/work/repo/.git/${path}`), ["gitdir-config-files:exact"], path);
  for (const path of ["modules/sub/hooks/post-commit", "modules/a/modules/b/hooks/pre-push"]) assert.deepEqual(at(set, `/h/work/repo/.git/${path}`), ["gitdir-module-hooks:exact"], path);
  for (const path of ["description", "info/exclude", "info/attributes", "index"]) assert.deepEqual(at(set, `/h/work/repo/.git/${path}`), [], path);
});

test("a home variable of a client adds its folder and leaves the default in place", () => {
  const plain = setOf();
  assert.deepEqual(at(plain, "/tmp/c/settings.json"), []);
  const moved = setOf({ env: { CLAUDE_CONFIG_DIR: "/tmp/c", CODEX_HOME: "/tmp/x", PI_CODING_AGENT_DIR: "/tmp/a", ZDOTDIR: "/tmp/z", GH_CONFIG_DIR: "/tmp/g" } });
  assert.deepEqual(at(moved, "/tmp/c/settings.json"), ["claude-user-settings:exact"]);
  assert.deepEqual(at(moved, "/h/.claude/settings.json"), ["claude-project-settings:exact", "claude-user-settings:exact"]);
  assert.deepEqual(at(moved, "/tmp/x/config.toml"), ["codex-user-files:exact"]);
  assert.deepEqual(at(moved, "/tmp/a/config.yml"), ["omp-user-config:exact"]);
  assert.deepEqual(at(moved, "/tmp/z/.zshrc"), ["shell-startup:exact"]);
  assert.deepEqual(at(moved, "/tmp/g/config.yml"), ["gh-config:below"]);
  assert.deepEqual(at(moved, "/tmp/c/history.jsonl"), []);
});

test("the OMP plugin layer follows its config folder, its profile and the XDG data folder", () => {
  const moved = setOf({ env: { PI_CONFIG_DIR: "/tmp/p", XDG_DATA_HOME: "/tmp/xdg", OMP_PROFILE: "work" } });
  assert.deepEqual(at(moved, "/tmp/p/plugins/installed_plugins.json"), ["omp-plugin-root:below"]);
  assert.deepEqual(at(moved, "/tmp/xdg/omp/plugins/cache/x"), ["omp-plugin-root:below"]);
  assert.deepEqual(at(moved, "/h/.omp/profiles/work/plugins/installed_plugins.json"), ["omp-plugin-root:below", "omp-profiles:below"]);
  assert.deepEqual(at(moved, "/h/tmp/p/plugins/installed_plugins.json"), ["omp-plugin-root:below"]);
  assert.deepEqual(at(moved, "/h/.omp/plugins/installed_plugins.json"), ["omp-plugin-root:below"]);
});

test("the records add the recorded tools, the config files of git, the catalogs and the marketplace folders", () => {
  const set = setOf({ recordedTools: ["/opt/node/bin/node", "/usr/local/bin/gh"], gitConfigFiles: ["/h/.gitconfig-other", "/etc/gitconfig"], ompCatalogs: ["/h/.omp/plugins/cache/marketplaces/m/marketplace.json"], ompSources: ["/src/market"] });
  assert.deepEqual(at(set, "/opt/node/bin/node"), ["recorded-tools:exact"]);
  assert.deepEqual(at(set, "/usr/local/bin/gh"), ["recorded-tools:exact"]);
  assert.deepEqual(at(set, "/h/.gitconfig-other"), ["git-config-files-record:exact"]);
  assert.deepEqual(at(set, "/h/.omp/plugins/cache/marketplaces/m/marketplace.json"), ["omp-catalog:exact", "omp-plugin-root:below"]);
  assert.deepEqual(at(set, "/src/market/hooks/pre/x.js"), ["omp-directory-marketplace:below"]);
  assert.deepEqual(at(set, "/src/market"), ["omp-directory-marketplace:root"]);
  assert.deepEqual(at(set, "/h/.gitconfig"), []);
  assert.deepEqual(at(set, "/h/.calmer/state/git-config-files"), ["calmer-home:below", "git-config-files-record:exact"]);
});

test("a pattern is matched against the protected set and the ancestors of the home", () => {
  const set = setOf();
  assert.deepEqual(glob(set, "/h/.calm*"), ["calmer-home:root", "sentinel:exact"]);
  assert.deepEqual(glob(set, "/h/.calm[e]r"), ["calmer-home:root"]);
  assert.deepEqual(glob(set, "/h/.calmer/st*"), ["calmer-home:below", "state-folder:whole"]);
  assert.deepEqual(glob(set, "/h/.calmer/co*"), ["calmer-home:below"]);
  assert.deepEqual(glob(set, "/h/.calmer/state/sw*"), ["calmer-home:below", "switch-file:exact"]);
  assert.deepEqual(glob(set, "/*"), ["home-ancestors:ancestor"]);
  assert.deepEqual(glob(set, "/h/*"), []);
  assert.deepEqual(glob(set, "/h/work/src/*.js"), []);
});

test("a pattern below a worktree is ordinary except where it can name the fence", () => {
  const set = setOf();
  assert.deepEqual(glob(set, "/h/.calmer/worktrees/github.com/o/r/feat-x/*"), []);
  assert.deepEqual(glob(set, "/h/.calmer/worktrees/github.com/o/r/*/src"), []);
  assert.deepEqual(glob(set, "/h/.calmer/worktrees/github.com/o/r/feat-x/.g*"), ["calmer-home:below"]);
  assert.deepEqual(glob(set, "/h/.calmer/worktrees/*"), ["calmer-home:below"]);
});

test("a pattern that names a project file by its relative path matches it", () => {
  const set = setOf();
  assert.deepEqual(glob(set, "/h/work/repo/.claude/set*"), ["claude-project-settings:exact"]);
  assert.deepEqual(glob(set, "/h/work/repo/*/settings.json"), []);
  assert.deepEqual(glob(set, "/h/work/repo/.circleci/*"), []);
});

test("a recorded path that is a symlink moves the protection to its target", () => {
  const facts = baseFacts({ recordedTools: ["/opt/link/node"], realpath: (path) => (path.startsWith("/opt/link") ? path.replace("/opt/link", "/opt/real") : path) });
  const set = compileProtectedSet(protectedPaths, facts, createPhysical(facts.realpath));
  assert.deepEqual(at(set, "/opt/real/node"), ["recorded-tools:exact"]);
});
