import assert from "node:assert/strict";
import { cpSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { describeCommit } from "../tools/gate/fingerprint.mjs";
import { CHECK_STEPS, CLIENTS } from "../tools/gate/verify.mjs";
import { parseArgs } from "../tools/release/integrity.mjs";
import { matrixSection } from "./lib/matrix-section.mjs";
import { commitAll, gitIn, makeRepo } from "./lib/repo.mjs";
import { REPO_ROOT, tmpDir, writeFiles } from "./lib/tmp.mjs";
import { parseSteps, runScript, stepNamed, workflowText } from "./lib/workflow.mjs";

const RELEASE = workflowText("release.yml");
const VERSION_STEP = "Check that the tag is the package version";
const CHANGELOG_STEP = "Check that the changelog section of the tag has text";
const RECORD_STEP = "Verify the release record against the tree of the tag";
const ROLES = [
  ["version", (step) => step.run?.includes("package.json") && step.run.includes("${GITHUB_REF_NAME}")],
  ["validate release", (step) => step.run === "npm run validate:release"],
  ["integrity list", (step) => step.run?.includes("integrity.mjs --integrity") && !step.run.includes("--write")],
  ["changelog", (step) => step.run?.includes("CHANGELOG.md")],
  ["record", (step) => step.run?.includes("integrity.mjs --record")],
];

function releaseProblems(text) {
  const steps = parseSteps(text);
  const problems = ROLES.filter(([, test]) => !steps.some(test)).map(([role]) => `missing step: ${role}`);
  if (!/^on:\n {2}push:\n {4}tags: \['v\*'\]\n\n/m.test(text)) problems.push("trigger: only the push of a v* tag may start release.yml");
  if (!/^permissions:\n {2}contents: read\n\njobs:/m.test(text) || /write|permissions:[^\n]*\S/.test(text.replace(/^permissions:\n/m, ""))) problems.push("permissions: release.yml may only read contents");
  if (/gh release|gh api|git push|git tag|npm publish|npm pack|--write|GH_TOKEN|NPM_TOKEN|NODE_AUTH_TOKEN|secrets\./.test(text)) problems.push("read-only: release.yml writes or holds a token");
  for (const step of steps.filter((candidate) => candidate.uses)) if (!/@[0-9a-f]{40}$/.test(step.uses)) problems.push(`pinned: ${step.uses}`);
  return problems;
}

const MUTANTS = [
  ["a write permission", (text) => text.replace("contents: read", "contents: write"), /permissions: release\.yml may only read contents/],
  ["a branch trigger", (text) => text.replace("tags: ['v*']", "tags: ['v*']\n    branches: [main]"), /trigger: only the push of a v\* tag/],
  ["a pull request trigger", (text) => text.replace("on:\n  push:", "on:\n  pull_request:\n  push:"), /trigger: only the push of a v\* tag/],
  ["the release created by the runner", (text) => `${text}      - run: gh release create "\${GITHUB_REF_NAME}" --verify-tag\n`, /read-only: release\.yml writes or holds a token/],
  ["a token", (text) => text.replace("    steps:\n", "    env:\n      NPM_TOKEN: x\n    steps:\n"), /read-only: release\.yml writes or holds a token/],
  ["an unpinned action", (text) => text.replace(/setup-node@[0-9a-f]{40}/, "setup-node@v4"), /pinned: actions\/setup-node@v4/],
  ["no verify of the record", (text) => text.replace("integrity.mjs --record", "integrity.mjs --rulesets"), /missing step: record/],
  ["an integrity list that is written and not checked", (text) => text.replace("integrity.mjs --integrity", "integrity.mjs --integrity --write"), /missing step: integrity list/],
  ["no validate release", (text) => text.replace("npm run validate:release", "npm test"), /missing step: validate release/],
  ["no changelog check", (text) => text.replaceAll("CHANGELOG.md", "README.md"), /missing step: changelog/],
];

test("the release.yml of this repository only verifies the tag and has no problem", () => {
  assert.deepEqual(releaseProblems(RELEASE), []);
});

for (const [name, mutate, expected] of MUTANTS) {
  test(`a release.yml with ${name} is refused`, () => {
    const mutant = mutate(RELEASE);
    assert.notEqual(mutant, RELEASE);
    assert.match(releaseProblems(mutant).join("\n"), expected);
  });
}

test("every integrity tool call and every npm script of release.yml and publish.yml exists", () => {
  const scripts = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")).scripts;
  for (const name of ["release.yml", "publish.yml"]) {
    for (const step of parseSteps(workflowText(name)).filter((candidate) => candidate.run)) {
      for (const [, flags] of step.run.matchAll(/integrity\.mjs ([^\n]*)/g)) {
        const argv = flags.replace(/"\$\{[^"]*\}"/g, "x.tgz").split(" ");
        assert.notEqual(parseArgs(argv), null, `${name}: integrity.mjs ${flags}`);
      }
      for (const [, script] of step.run.matchAll(/npm run (\S+)/g)) assert.ok(scripts[script], `${name}: npm run ${script}`);
    }
  }
});

test("the changelog step fails on an empty section, a missing heading and a missing file, and passes on text", (t) => {
  const script = stepNamed(RELEASE, CHANGELOG_STEP).run;
  const cases = [
    ["text under the heading", "# Changelog\n\n## [2.0.0] - 2026-12-01\n\n- Breaking changes.\n\n## [1.0.1]\n\n- old\n", 0],
    ["text in the last section", "## [2.0.0]\nBreaking changes.\n", 0],
    ["an empty section", "## [2.0.0]\n\n## [1.0.1]\n\n- old\n", 1],
    ["a section of blank lines", "## [2.0.0]\n \n\t\n## [1.0.1]\n- old\n", 1],
    ["an empty last section", "## [1.0.1]\n- old\n\n## [2.0.0]\n", 1],
    ["no heading for the tag", "## [1.0.1]\n- old\n", 1],
    ["the heading of a longer version", "## [2.0.01]\n- text\n", 1],
    ["text under another heading only", "## [Unreleased]\n- text\n\n## [2.0.0]\n\n", 1],
  ];
  for (const [name, changelog, code] of cases) {
    const cwd = writeFiles(tmpDir(t), { "CHANGELOG.md": changelog });
    const result = runScript(script, { cwd, env: { GITHUB_REF_NAME: "v2.0.0" } });
    assert.equal(result.code, code, name);
    if (code === 1) assert.match(result.out, /CHANGELOG\.md has no text under the heading ## \[2\.0\.0\]/, name);
  }
  assert.equal(runScript(script, { cwd: tmpDir(t), env: { GITHUB_REF_NAME: "v2.0.0" } }).code, 1);
});

test("a tag name with shell syntax in it fails the version and changelog steps and runs nothing", (t) => {
  const cwd = writeFiles(tmpDir(t), { "package.json": '{"version":"2.0.0"}\n', "CHANGELOG.md": "## [2.0.0]\ntext\n" });
  for (const tag of ["v2.0.0;touch injected", "v2.0.0$(touch injected)", "v2.0.0`touch injected`", "v2.0.0&&touch injected"]) {
    for (const name of [VERSION_STEP, CHANGELOG_STEP]) {
      assert.notEqual(runScript(stepNamed(RELEASE, name).run, { cwd, env: { GITHUB_REF_NAME: tag } }).code, 0, `${name}: ${tag}`);
    }
  }
  assert.equal(existsSync(join(cwd, "injected")), false);
  assert.equal(runScript(stepNamed(RELEASE, VERSION_STEP).run, { cwd, env: { GITHUB_REF_NAME: "v2.0.0" } }).code, 0);
});

const passing = (name) => ({ name, total: 4, failed: 0, skipped: 0 });
const complete = ({ fingerprint, gateDigest }) => ({
  v: 1, fingerprint, gateDigest, at: "2026-11-30T10:00:00.000Z", node: "22.22.3", os: "linux", arch: "arm64",
  check: CHECK_STEPS.map(passing), matrix: matrixSection(), "e2e-live": [passing("live")], "e2e-clients": CLIENTS.map(passing), evals: CLIENTS.map(passing),
});

function taggedRepo(t) {
  const root = makeRepo(t, {
    "package.json": `${JSON.stringify({ name: "fixture", version: "2.0.0", scripts: { test: "node --test" } })}\n`,
    "openspec/ownership/process-tooling.json": `${JSON.stringify({ prefixes: ["tests/tools/gate"] })}\n`,
    "src/app.mjs": "export const answer = 42;\n",
  });
  for (const folder of ["gate", "release"]) cpSync(join(REPO_ROOT, "tests/tools", folder), join(root, "tests/tools", folder), { recursive: true });
  const tree = commitAll(root, "the tools");
  writeFiles(root, { "evidence/release.json": `${JSON.stringify(complete(describeCommit(root, tree)), null, 2)}\n` });
  commitAll(root, "the release record");
  return root;
}

test("C133: the record step as written passes on the tree that the record covers", (t) => {
  const result = runScript(stepNamed(RELEASE, RECORD_STEP).run, { cwd: taggedRepo(t) });
  assert.deepEqual([result.code, result.out, result.err], [0, "ok: release record\n", ""]);
});

test("C133: the record step as written fails when the tag's commit is not the tree that the record covers, and writes nothing", (t) => {
  const root = taggedRepo(t);
  writeFiles(root, { "src/app.mjs": "export const answer = 43;\n" });
  commitAll(root, "a commit after the record");
  const before = readFileSync(join(root, "evidence/release.json"), "utf8");
  const result = runScript(stepNamed(RELEASE, RECORD_STEP).run, { cwd: root });
  assert.equal(result.code, 1);
  assert.match(result.err, /the record is for another tree: its fingerprint differs/);
  assert.equal(readFileSync(join(root, "evidence/release.json"), "utf8"), before);
  assert.equal(gitIn(root, "status", "--porcelain"), "");
});
