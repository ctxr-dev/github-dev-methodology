import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { SKILL_DIR } from "../seams/lib/tmp.mjs";
import { loadGuardData } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-data.mjs";
import { splitComponents } from "../../plugins/calmer/skills/calmer/scripts/core/authority/path-glob.mjs";
import { loadProtectedFacts } from "../../plugins/calmer/skills/calmer/scripts/core/authority/protected-facts.mjs";
import { compileProtectedSet, literalMatches, patternMatches } from "../../plugins/calmer/skills/calmer/scripts/core/authority/protected-set.mjs";
import { createPhysical } from "../../plugins/calmer/skills/calmer/scripts/core/authority/resolve-path.mjs";

const { protectedPaths } = loadGuardData(join(SKILL_DIR, "assets/guard"));

const baseFacts = (extra = {}) => ({
  account: "/h", calmerHome: "/h/.calmer", env: {}, cwd: "/h/work/repo", recordedTools: [], gitConfigFiles: [], ompCatalogs: [], ompSources: [], gitDirs: ["/h/work/repo/.git"], worktreeRoots: ["/h/.calmer/worktrees"], realpath: (path) => path, ...extra,
});

const setOf = (extra) => {
  const facts = baseFacts(extra);
  return compileProtectedSet(protectedPaths, facts, createPhysical(facts.realpath));
};

const ids = (matches) => matches.map((match) => `${match.id}:${match.how}`).sort();
const at = (set, path) => ids(literalMatches(set, splitComponents(path)));
const glob = (set, pattern) => ids(patternMatches(set, [splitComponents(pattern)]));

test("R3-AU3 F7: XDG_CONFIG_HOME adds the gh folder and the fish folder and leaves the defaults in place", () => {
  const moved = setOf({ env: { XDG_CONFIG_HOME: "/x/cfg" } });
  for (const name of ["config.yml", "hosts.yml", "state.yml"]) assert.deepEqual(at(moved, `/x/cfg/gh/${name}`), ["gh-config:below"], name);
  assert.deepEqual(at(moved, "/x/cfg/fish/conf.d/a.fish"), ["fish-config:below"]);
  assert.deepEqual(at(moved, "/x/cfg/fish/config.fish"), ["fish-config:below"]);
  assert.deepEqual(at(moved, "/h/.config/gh/hosts.yml"), ["gh-config:below"]);
  assert.deepEqual(at(moved, "/h/.config/fish/config.fish"), ["fish-config:below"]);
  for (const path of ["/x/cfg/gh-notes.txt", "/x/cfg/ghx/hosts.yml", "/x/cfg/other/a.fish", "/x/cfg/hosts.yml", "/x/gh/hosts.yml"]) assert.deepEqual(at(moved, path), [], path);
});

test("R3-AU3 F7: the folder of GH_CONFIG_DIR, of XDG_CONFIG_HOME and the default are protected together", () => {
  const both = setOf({ env: { GH_CONFIG_DIR: "/g/ghcfg", XDG_CONFIG_HOME: "/x/cfg" } });
  for (const path of ["/g/ghcfg/hosts.yml", "/x/cfg/gh/hosts.yml", "/h/.config/gh/hosts.yml"]) assert.deepEqual(at(both, path), ["gh-config:below"], path);
});

test("R3-AU3 F7: a home form of XDG_CONFIG_HOME is read against the account folder", () => {
  const moved = setOf({ env: { XDG_CONFIG_HOME: "~/xc" } });
  assert.deepEqual(at(moved, "/h/xc/gh/hosts.yml"), ["gh-config:below"]);
  assert.deepEqual(at(moved, "/h/xc/fish/config.fish"), ["fish-config:below"]);
});

test("R3-AU3 F7: a relative XDG_CONFIG_HOME is read against the session folder and against the account folder", () => {
  const moved = setOf({ env: { XDG_CONFIG_HOME: "xc" } });
  for (const base of ["/h/work/repo/xc", "/h/xc"]) {
    assert.deepEqual(at(moved, `${base}/gh/hosts.yml`), ["gh-config:below"], base);
    assert.deepEqual(at(moved, `${base}/fish/config.fish`), ["fish-config:below"], base);
  }
  assert.deepEqual(at(moved, "/h/work/xc/gh/hosts.yml"), []);
  const noSession = setOf({ env: { XDG_CONFIG_HOME: "xc" }, cwd: null });
  assert.deepEqual(at(noSession, "/h/xc/gh/hosts.yml"), ["gh-config:below"]);
  assert.deepEqual(at(noSession, "/h/work/repo/xc/gh/hosts.yml"), []);
});

test("R3-AU3 F7: a relative GH_CONFIG_DIR is read the same way", () => {
  const moved = setOf({ env: { GH_CONFIG_DIR: "ghcfg" } });
  assert.deepEqual(at(moved, "/h/work/repo/ghcfg/hosts.yml"), ["gh-config:below"]);
  assert.deepEqual(at(moved, "/h/ghcfg/hosts.yml"), ["gh-config:below"]);
});

test("R3-AU3 F7: an empty or unset XDG_CONFIG_HOME adds nothing", () => {
  for (const env of [{}, { XDG_CONFIG_HOME: "" }]) {
    const plain = setOf({ env });
    assert.deepEqual(at(plain, "/gh/hosts.yml"), []);
    assert.deepEqual(at(plain, "/h/work/repo/gh/hosts.yml"), []);
  }
});

test("R3-AU3 F7: a pattern that reaches the moved gh folder is matched", () => {
  const moved = setOf({ env: { XDG_CONFIG_HOME: "/x/cfg" } });
  assert.deepEqual(glob(moved, "/x/cfg/gh*/hosts.yml"), ["gh-config:below"]);
  assert.deepEqual(glob(moved, "/x/cfg/fi*/config.fish"), ["fish-config:below"]);
});

test("R3-AU3 F8: XDG_STATE_HOME adds the OMP memories folder and its profile form", () => {
  const moved = setOf({ env: { XDG_STATE_HOME: "/x/state", OMP_PROFILE: "work" } });
  assert.deepEqual(at(moved, "/x/state/omp/memories/global/memory_summary.md"), ["omp-user-memories:below"]);
  assert.deepEqual(at(moved, "/x/state/omp/profiles/work/memories/MEMORY.md"), ["omp-user-memories:below"]);
  assert.deepEqual(at(moved, "/h/.omp/agent/memories/MEMORY.md"), ["omp-user-memories:below"]);
  for (const path of ["/x/state/omp/notes.txt", "/x/state/omp/memories-notes.md", "/x/state/other/memories/a.md", "/x/state/memories/a.md", "/x/state/omp/profiles/other/memories-x.md"]) assert.deepEqual(at(moved, path), [], path);
});

test("R3-AU3 F8: a relative XDG_STATE_HOME is read against the session folder and the account folder", () => {
  const moved = setOf({ env: { XDG_STATE_HOME: "xs" } });
  for (const base of ["/h/work/repo/xs", "/h/xs"]) assert.deepEqual(at(moved, `${base}/omp/memories/a.md`), ["omp-user-memories:below"], base);
});

test("R3-AU3 F7: the git files of XDG_CONFIG_HOME are protected, with the defaults", () => {
  const moved = setOf({ env: { XDG_CONFIG_HOME: "/x/cfg" } });
  for (const name of ["config", "attributes", "ignore", "hooks/pre-commit"]) {
    assert.deepEqual(at(moved, `/x/cfg/git/${name}`), ["git-xdg-config:below"], name);
    assert.deepEqual(at(moved, `/h/.config/git/${name}`), ["git-xdg-config:below"], name);
  }
  assert.deepEqual(at(moved, "/x/cfg/git-notes.txt"), []);
});

test("R3-AU3 F7: the facts carry the session folder only when it is absolute", () => {
  assert.equal(loadProtectedFacts({ account: "/h", env: {}, cwd: "/h/work/repo" }).cwd, "/h/work/repo");
  assert.equal(loadProtectedFacts({ account: "/h", env: {}, cwd: "relative" }).cwd, null);
  assert.equal(loadProtectedFacts({ account: "/h", env: {} }).cwd, null);
});

test("R3-AU3 F7: the data names the XDG roots", () => {
  assert.equal(protectedPaths.roots.xdgConfig.default, "~/.config");
  assert.deepEqual(protectedPaths.roots.xdgConfig.variables, ["XDG_CONFIG_HOME"]);
  assert.equal(protectedPaths.roots.ompState.default, "~/.omp/agent");
  assert.deepEqual(protectedPaths.roots.ompState.variables, ["XDG_STATE_HOME", "OMP_PROFILE", "PI_PROFILE"]);
  for (const name of ["xdgConfig", "ompState"]) assert.ok(protectedPaths.templateVariables.includes(name), name);
  const entry = (id) => protectedPaths.entries.find((candidate) => candidate.id === id);
  assert.deepEqual(entry("gh-config").paths, ["{ghConfig}", "{xdgConfig}/gh"]);
  assert.deepEqual(entry("fish-config").paths, ["{xdgConfig}/fish"]);
  assert.deepEqual(entry("omp-user-memories").paths, ["{ompAgent}/memories", "{ompState}/memories"]);
  assert.deepEqual(entry("git-xdg-config").paths, ["{xdgConfig}/git"]);
});
