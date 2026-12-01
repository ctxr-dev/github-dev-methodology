import assert from "node:assert/strict";
import { test } from "node:test";
import { catalogProblems, versionProblems } from "./lib/versions.mjs";
import { VERSION, json, makeRoot, manifest } from "./lib/tree.mjs";

const CLAUDE = ".claude-plugin/marketplace.json";
const CODEX = ".agents/plugins/marketplace.json";
const entryOf = (source, extra = {}) => json({ name: "calmer", plugins: [{ name: "calmer", source, ...extra }] });
const subdir = (extra = {}) => ({ source: "git-subdir", url: "https://github.com/ctxr-dev/calmer.git", path: "plugins/calmer", ref: `v${VERSION}`, ...extra });

test("a tree whose four version files agree has no version problem", (t) => {
  assert.deepEqual(versionProblems(makeRoot(t)), []);
});

for (const path of ["plugins/calmer/package.json", "plugins/calmer/.claude-plugin/plugin.json", "plugins/calmer/.codex-plugin/plugin.json"]) {
  test(`a version in ${path} that differs from package.json is named`, (t) => {
    const root = makeRoot(t, { [path]: manifest("1.0.1") });
    assert.deepEqual(versionProblems(root), [`${path} version 1.0.1 differs from the package.json version ${VERSION}`]);
  });
}

test("a version that is not a plain x.y.z version is refused", (t) => {
  const root = makeRoot(t, {}, "2.0");
  assert.ok(versionProblems(root).some((problem) => problem.includes("is not a plain x.y.z version")));
});

test("a missing version file is named", (t) => {
  const root = makeRoot(t, { "plugins/calmer/.codex-plugin/plugin.json": null });
  assert.deepEqual(versionProblems(root), ["plugins/calmer/.codex-plugin/plugin.json is missing"]);
});

test("catalogs of the right shape have no problem", (t) => {
  assert.deepEqual(catalogProblems(makeRoot(t)), []);
});

for (const [path, source] of [[CLAUDE, subdir()], [CODEX, { source: "local", path: "./plugins/calmer" }]]) {
  test(`a catalog entry with a version key is refused in ${path}`, (t) => {
    const root = makeRoot(t, { [path]: entryOf(source, { version: VERSION }) });
    assert.deepEqual(catalogProblems(root), [`${path} must not carry a version on the plugin entry: the plugin manifest holds it`]);
  });
}

test("the Claude catalog must pin the plugin to the tag of the package version", (t) => {
  const root = makeRoot(t, { [CLAUDE]: entryOf(subdir({ ref: "v1.0.1" })) });
  assert.deepEqual(catalogProblems(root), [`${CLAUDE} source.ref must be v${VERSION}`]);
});

test("the Claude catalog must point at the plugin folder of this repository", (t) => {
  const root = makeRoot(t, { [CLAUDE]: entryOf(subdir({ path: "plugins/other", url: "https://github.com/ctxr-dev/other.git" })) });
  assert.deepEqual(catalogProblems(root), [`${CLAUDE} source.url must be https://github.com/ctxr-dev/calmer.git`, `${CLAUDE} source.path must be plugins/calmer`]);
});

test("a relative source in the Claude catalog is refused, because OMP reads the catalog without a clone", (t) => {
  const root = makeRoot(t, { [CLAUDE]: entryOf("./plugins/calmer") });
  assert.ok(catalogProblems(root).some((problem) => problem.includes(`${CLAUDE} source.source must be git-subdir`)));
});

test("a catalog that names the old marketplace is refused in both files", (t) => {
  const root = makeRoot(t, {
    [CLAUDE]: json({ name: "gdm", plugins: [{ name: "calmer", source: subdir() }] }),
    [CODEX]: json({ name: "gdm", plugins: [{ name: "calmer", source: { source: "local", path: "./plugins/calmer" } }] }),
  });
  assert.deepEqual(catalogProblems(root), [`${CLAUDE} must name the marketplace calmer`, `${CODEX} must name the marketplace calmer`]);
});

test("the Codex catalog must point at a plugin folder that exists", (t) => {
  const root = makeRoot(t, { [CODEX]: entryOf({ source: "local", path: "./plugins/missing" }) });
  assert.deepEqual(catalogProblems(root), [`${CODEX} source.path must be ./plugins/calmer`, `${CODEX} points at plugins/missing, which has no .codex-plugin/plugin.json`]);
});

test("a catalog that lists two plugins is refused", (t) => {
  const two = json({ name: "calmer", plugins: [{ name: "calmer", source: subdir() }, { name: "other", source: subdir() }] });
  assert.deepEqual(catalogProblems(makeRoot(t, { [CLAUDE]: two })), [`${CLAUDE} must list exactly one plugin`]);
});

test("a missing catalog is named", (t) => {
  assert.deepEqual(catalogProblems(makeRoot(t, { [CODEX]: null })), [`${CODEX} is missing`]);
});
