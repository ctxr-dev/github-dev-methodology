import assert from "node:assert/strict";
import { test } from "node:test";
import { pathProblems } from "./lib/paths.mjs";
import { ROOT, json, makeRoot } from "./lib/tree.mjs";

const PLUGIN = "plugins/calmer";
const CLAUDE_HOOKS = `${PLUGIN}/hooks/hooks.json`;
const CODEX_HOOKS = `${PLUGIN}/hooks/codex-hooks.json`;
const CODEX_MANIFEST = `${PLUGIN}/.codex-plugin/plugin.json`;
const PLUGIN_PACKAGE = `${PLUGIN}/package.json`;

const hooksJson = (command) => json({ hooks: { SessionStart: [{ hooks: [{ type: "command", command }] }] } });
const launcher = (variable) => `"${variable}/skills/calmer/scripts/clients/launcher.sh" --client x`;
const codexManifest = (overrides) => json({ name: "calmer", version: "2.0.0", skills: "./skills/", hooks: "./hooks/codex-hooks.json", ...overrides });

test("the hook files, the Codex manifest and the OMP extension of this repository name files that exist", () => {
  assert.deepEqual(pathProblems(ROOT), []);
});

test("a tree whose hook commands, manifest paths and extension all exist has no path problem", (t) => {
  assert.deepEqual(pathProblems(makeRoot(t)), []);
});

test("a hook command that runs a script the plugin lacks is named", (t) => {
  const root = makeRoot(t, { [CLAUDE_HOOKS]: hooksJson('"${CLAUDE_PLUGIN_ROOT}/skills/calmer/scripts/clients/gone.sh" --client claude') });
  assert.deepEqual(pathProblems(root), [`${CLAUDE_HOOKS} runs skills/calmer/scripts/clients/gone.sh, which does not exist in ${PLUGIN}`]);
});

for (const variable of ["${PLUGIN_ROOT}", "$PLUGIN_ROOT"]) {
  test(`a Codex hook command with ${variable} that runs a missing script is named`, (t) => {
    const root = makeRoot(t, { [CODEX_HOOKS]: hooksJson(launcher(variable).replace("launcher.sh", "gone.sh")) });
    assert.deepEqual(pathProblems(root), [`${CODEX_HOOKS} runs skills/calmer/scripts/clients/gone.sh, which does not exist in ${PLUGIN}`]);
  });
}

test("a hook file with no command that runs a plugin file is refused, so an empty file cannot pass", (t) => {
  const root = makeRoot(t, { [CODEX_HOOKS]: hooksJson("true") });
  assert.deepEqual(pathProblems(root), [`${CODEX_HOOKS} has no command that runs a file of the plugin`]);
});

test("a missing hook file is named", (t) => {
  assert.deepEqual(pathProblems(makeRoot(t, { [CLAUDE_HOOKS]: null })), [`${CLAUDE_HOOKS} is missing`]);
});

for (const key of ["skills", "hooks"]) {
  test(`a Codex manifest whose ${key} path names nothing is named`, (t) => {
    const root = makeRoot(t, { [CODEX_MANIFEST]: codexManifest({ [key]: "./nothing/" }) });
    assert.deepEqual(pathProblems(root), [`${CODEX_MANIFEST} ${key} names ./nothing/, which does not exist in ${PLUGIN}`]);
  });

  test(`a Codex manifest with no ${key} path is named`, (t) => {
    const root = makeRoot(t, { [CODEX_MANIFEST]: codexManifest({ [key]: undefined }) });
    assert.deepEqual(pathProblems(root), [`${CODEX_MANIFEST} has no ${key} path`]);
  });
}

test("an OMP extension file that does not exist is named", (t) => {
  const root = makeRoot(t, { [PLUGIN_PACKAGE]: json({ name: "calmer", version: "2.0.0", omp: { extensions: ["./omp/gone.js"] } }) });
  assert.deepEqual(pathProblems(root), [`${PLUGIN_PACKAGE} omp.extensions names ./omp/gone.js, which does not exist in ${PLUGIN}`]);
});

test("a plugin package.json with no OMP extension list is refused", (t) => {
  const root = makeRoot(t, { [PLUGIN_PACKAGE]: json({ name: "calmer", version: "2.0.0" }) });
  assert.deepEqual(pathProblems(root), [`${PLUGIN_PACKAGE} lists no OMP extension in omp.extensions`]);
});

test("a missing manifest or package file is left to the version check, so no problem is said twice", (t) => {
  const root = makeRoot(t, { [CODEX_MANIFEST]: null, [PLUGIN_PACKAGE]: null });
  assert.deepEqual(pathProblems(root), []);
});
