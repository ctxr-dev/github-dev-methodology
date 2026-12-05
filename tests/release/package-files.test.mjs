import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { changelogProblems } from "./lib/changelog.mjs";
import { packageFilesProblems, packageMetadataProblems, scriptProblems } from "./lib/scripts.mjs";
import { shippedProblems } from "./lib/shipped.mjs";
import { VERSION, goodFiles, json, makeRoot } from "./lib/tree.mjs";

const WORKFLOWS = ".github/workflows";
const GOOD_SCRIPTS = JSON.parse(goodFiles()["package.json"]).scripts;
const packageWith = (scripts) => ({ "package.json": json({ name: "@ctxr/calmer", version: VERSION, scripts }) });
const changelog = (body) => ({ "CHANGELOG.md": `# Changelog\n\n## [Unreleased]\n\n## [${VERSION}] - 2026-12-01\n${body}\n## [1.0.1] - 2026-11-21\n\n- Older text.\n` });

function withFile(root, path, text = "") {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
  return root;
}

test("a changelog with text under the section of the package version has no problem", (t) => {
  assert.deepEqual(changelogProblems(makeRoot(t)), []);
});

test("a package version with no changelog section is named", (t) => {
  const root = makeRoot(t, { "CHANGELOG.md": "# Changelog\n\n## [Unreleased]\n\n## [1.0.1] - 2026-11-21\n\n- Older text.\n" });
  assert.deepEqual(changelogProblems(root), [`CHANGELOG.md has no ## [${VERSION}] section for the package version`]);
});

test("an empty changelog section is refused even when the next section has text", (t) => {
  assert.deepEqual(changelogProblems(makeRoot(t, changelog("\n"))), [`CHANGELOG.md has no text under ## [${VERSION}]`]);
});

test("a changelog that is missing is named", (t) => {
  assert.deepEqual(changelogProblems(makeRoot(t, { "CHANGELOG.md": null })), ["CHANGELOG.md is missing"]);
});

test("a package.json with every required script and no dangling file has no script problem", (t) => {
  assert.deepEqual(scriptProblems(makeRoot(t)), []);
});

test("a required script that is missing is named", (t) => {
  const root = makeRoot(t, packageWith({ test: "node --test", check: GOOD_SCRIPTS.check }));
  const problems = scriptProblems(root);
  for (const name of ["evals", "mutate", "record", "merge", "secrets:refresh", "validate:release", "openspec:check", "e2e:clients", "e2e:live"]) assert.ok(problems.includes(`package.json has no ${name} script`), name);
});

test("a script that runs a file that does not exist is named with the script and the file", (t) => {
  const root = makeRoot(t, packageWith({ ...GOOD_SCRIPTS, "e2e:ghost": "node e2e/ghost/run.mjs" }));
  assert.deepEqual(scriptProblems(root), ["package.json script e2e:ghost runs e2e/ghost/run.mjs, which does not exist"]);
});

const withFiles = (files) => ({ "package.json": json({ name: "@ctxr/calmer", version: VERSION, files, scripts: GOOD_SCRIPTS }) });

test("a package.json that packs only the plugin folder has no files problem", (t) => {
  assert.deepEqual(packageFilesProblems(makeRoot(t)), []);
});

test("a package.json with no files list is refused, because npm would pack tests, evals and fixtures", (t) => {
  assert.deepEqual(packageFilesProblems(makeRoot(t, packageWith(GOOD_SCRIPTS))), ["package.json has no files list, so npm would pack tests, evals and fixtures"]);
});

test("a files list that leaves out the plugin folder is refused", (t) => {
  assert.deepEqual(packageFilesProblems(makeRoot(t, withFiles(["LICENSE"]))), ["package.json files must list plugins/calmer"]);
});

for (const folder of ["tests", "evals", "e2e", "docs", "openspec", ".github"]) {
  test(`a files list that names ${folder} is refused`, (t) => {
    const root = makeRoot(t, withFiles(["plugins/calmer", `${folder}/x`]));
    assert.deepEqual(packageFilesProblems(root), [`package.json files lists ${folder}/x, which must not ship`]);
  });
}

const GOOD_PACKAGE = JSON.parse(goodFiles()["package.json"]);
const withoutField = (field) => ({ "package.json": json(Object.fromEntries(Object.entries(GOOD_PACKAGE).filter(([key]) => key !== field))) });

test("a package.json that names the repository, the license, the homepage and the bugs url has no metadata problem", (t) => {
  assert.deepEqual(packageMetadataProblems(makeRoot(t)), []);
});

for (const [field, wanted] of [
  ["repository", '{"type":"git","url":"git+https://github.com/ctxr-dev/calmer.git"}'],
  ["license", '"MIT"'],
  ["homepage", '"https://github.com/ctxr-dev/calmer"'],
  ["bugs", '{"url":"https://github.com/ctxr-dev/calmer/issues"}'],
]) {
  test(`a package.json with no ${field} is named`, (t) => {
    assert.deepEqual(packageMetadataProblems(makeRoot(t, withoutField(field))), [`package.json ${field} must be ${wanted}`]);
  });
}

test("a repository url that names the old repository is refused, because provenance binds to the repository name", (t) => {
  const oldName = { type: "git", url: "git+https://github.com/ctxr-dev/github-dev-methodology.git" };
  const root = makeRoot(t, { "package.json": json({ ...GOOD_PACKAGE, repository: oldName }) });
  assert.deepEqual(packageMetadataProblems(root), ['package.json repository must be {"type":"git","url":"git+https://github.com/ctxr-dev/calmer.git"}']);
});

test("a package.json that is missing is named once by the metadata check", (t) => {
  assert.deepEqual(packageMetadataProblems(makeRoot(t, { "package.json": null })), ["package.json is missing"]);
});

test("a tree with only the two release workflows and no refused file has no shipped problem", (t) => {
  const root = makeRoot(t);
  withFile(root, `${WORKFLOWS}/release.yml`, "on:\n  push:\n    tags: ['v*']\n");
  withFile(root, `${WORKFLOWS}/publish.yml`, "on:\n  workflow_dispatch:\n");
  assert.deepEqual(shippedProblems(root), []);
});

test("a workflow with a schedule trigger is refused, because the dataset refresh stays manual", (t) => {
  const root = withFile(makeRoot(t), `${WORKFLOWS}/release.yml`, "on:\n  schedule:\n    - cron: '0 3 * * 1'\n");
  assert.deepEqual(shippedProblems(root), [`${WORKFLOWS}/release.yml has a schedule trigger: the pattern data refresh is a manual step at each tag`]);
});

test("a workflow other than release.yml and publish.yml is refused", (t) => {
  const root = withFile(makeRoot(t), `${WORKFLOWS}/ci.yml`, "on: push\n");
  assert.deepEqual(shippedProblems(root), [`${WORKFLOWS}/ci.yml is a workflow that runs on GitHub, and only release.yml and publish.yml may`]);
});

for (const [path, what] of [
  ["plugins/calmer/agents/helper.md", "a shipped helper agent"],
  ["plugins/calmer/.mcp.json", "an MCP server"],
  ["CODEOWNERS", "a generated CODEOWNERS file"],
  [".github/CODEOWNERS", "a generated CODEOWNERS file"],
  ["plugins/calmer/skills/calmer/scripts/commands/triage.mjs", "the triage command, which is v2.1 work"],
  ["plugins/calmer/skills/calmer/scripts/commands/metrics.mjs", "the metrics store, which is v2.1 work"],
]) {
  test(`${path} is refused as ${what}`, (t) => {
    const root = withFile(makeRoot(t), path, "x\n");
    assert.ok(shippedProblems(root).some((problem) => problem.includes(what)), what);
  });
}

test("a plugin manifest that declares an MCP server or agents is refused", (t) => {
  const root = makeRoot(t, { "plugins/calmer/.claude-plugin/plugin.json": json({ name: "calmer", version: VERSION, mcpServers: {} }) });
  assert.deepEqual(shippedProblems(root), ["plugins/calmer/.claude-plugin/plugin.json declares mcpServers, and v2.0.0 ships no MCP server or helper agent"]);
});
