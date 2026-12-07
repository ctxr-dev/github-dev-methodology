import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { commitAll, makeRepo } from "./lib/repo.mjs";
import { REPO_ROOT, tmpDir, writeFiles } from "./lib/tmp.mjs";
import { parseSteps, runScript, stepNamed, workflowNames, workflowText } from "./lib/workflow.mjs";

const PUBLISH = workflowText("publish.yml");
const TAG_PATTERN = "^v[0-9]+\\.[0-9]+\\.[0-9]+$";
const TAG_STEP = "Check the tag";
const VERSION_STEP = "Check that the tag is the package version";
const RECORD_STEP = "Verify the release record against the tree of the tag";
const NPM_STEP = "Check that npm can publish with a trusted publisher";
const PUBLISH_FLAGS = ["--provenance", "--access public", "--ignore-scripts"];

const ROLES = [
  ["tag check", (step) => step.run?.includes(TAG_PATTERN)],
  ["checkout", (step) => step.uses?.startsWith("actions/checkout@")],
  ["setup-node", (step) => step.uses?.startsWith("actions/setup-node@")],
  ["version", (step) => step.run?.includes("package.json") && step.run.includes('"${TAG}"')],
  ["record", (step) => step.run?.includes("integrity.mjs --record")],
  ["pack", (step) => step.run?.includes("npm pack --ignore-scripts")],
  ["compare", (step) => step.run?.includes("integrity.mjs --pack ")],
  ["npm version check", (step) => step.run?.includes("npm --version") && !step.run.includes("npm publish")],
  ["publish", (step) => step.run?.includes("npm publish")],
];

const lastQuoted = (line) => /("[^"]*")\s*(?:\|\||$)/.exec(line)?.[1];

export function chainProblems(text) {
  const steps = parseSteps(text);
  const found = ROLES.map(([role, test]) => [role, steps.findIndex(test)]);
  const problems = found.filter(([, index]) => index === -1).map(([role]) => `missing step: ${role}`);
  const present = found.filter(([, index]) => index !== -1);
  for (let at = 1; at < present.length; at += 1) {
    if (present[at][1] < present[at - 1][1]) problems.push(`order: ${present[at][0]} comes before ${present[at - 1][0]}`);
  }
  const checkout = steps.find((step) => step.uses?.startsWith("actions/checkout@"));
  if (checkout?.with.ref !== "refs/tags/${{ env.TAG }}") problems.push("checkout: the ref must be the validated tag in env.TAG");
  if (checkout?.with["persist-credentials"] !== "false") problems.push("checkout: persist-credentials must be false");
  const pack = steps.find((step) => step.run?.includes("npm pack"));
  if (pack && !/--pack-destination "\$\{RUNNER_TEMP\}"/.test(pack.run)) problems.push("pack: the tarball must be written to the runner temp folder");
  const compared = steps.find((step) => step.run?.includes("integrity.mjs --pack "))?.run.split("\n").find((line) => line.includes("integrity.mjs --pack "));
  const published = steps.find((step) => step.run?.includes("npm publish"))?.run.split("\n").find((line) => line.includes("npm publish"));
  if (published) {
    for (const flag of PUBLISH_FLAGS) if (!published.includes(flag)) problems.push(`publish flags: npm publish needs ${flag}`);
    if (lastQuoted(published.split("||")[0]) !== lastQuoted(compared ?? "")) problems.push("publish: it must publish the tarball that was compared and not another file");
    if (!/\|\| \{ echo "[^"]+"; exit 1; \}/.test(published)) problems.push("publish: a refused publish must end in a plain message and exit 1");
  }
  return problems;
}

const stepBlock = (text, name) => new RegExp(`      - name: ${name}\\n(?:        .*\\n)+`).exec(text)[0];
const moveToEnd = (text, name) => text.replace(stepBlock(text, name), "") + stepBlock(text, name);
const removeStep = (text, name) => text.replace(stepBlock(text, name), "");

const MUTANTS = [
  ["a pack that runs scripts", (text) => text.replace("npm pack --ignore-scripts", "npm pack"), /missing step: pack/],
  ["no comparison with the record", (text) => text.replace(/\n {10}node tests\/tools\/release\/integrity\.mjs --pack [^\n]*/, ""), /missing step: compare/],
  ["no verify of the record", (text) => text.replace("integrity.mjs --record", "integrity.mjs --integrity"), /missing step: record/],
  ["the record verified after the publish", (text) => moveToEnd(text, RECORD_STEP), /order: .* comes before/],
  ["the tag checked after the checkout", (text) => moveToEnd(text, TAG_STEP), /order: /],
  ["no check of the npm version", (text) => removeStep(text, NPM_STEP), /missing step: npm version check/],
  ["the npm version checked after the publish", (text) => moveToEnd(text, NPM_STEP), /order: /],
  ["a publish of another file", (text) => text.replace(/--ignore-scripts "\$\{RUNNER_TEMP\}\/\$\{tarball\}" \|\|/, '--ignore-scripts "." ||'), /publish: it must publish the tarball that was compared/],
  ["a publish that runs scripts", (text) => text.replace("--access public --ignore-scripts", "--access public"), /publish flags: npm publish needs --ignore-scripts/],
  ["a publish with no provenance", (text) => text.replace("--provenance ", ""), /publish flags: npm publish needs --provenance/],
  ["a refused publish with no plain message", (text) => text.replace(/ \|\| \{ echo "npm refused[^\n]*\}/, ""), /a refused publish must end in a plain message/],
  ["a checkout that keeps the credentials", (text) => text.replace("          persist-credentials: false\n", ""), /persist-credentials must be false/],
  ["a checkout of the raw input", (text) => text.replace("refs/tags/${{ env.TAG }}", "refs/tags/${{ inputs.tag }}"), /the ref must be the validated tag/],
];

test("the publish.yml of this repository has the chain that the plan asks for and no problem", () => {
  assert.deepEqual(chainProblems(PUBLISH), []);
});

for (const [name, mutate, expected] of MUTANTS) {
  test(`C136: a publish.yml with ${name} is refused`, () => {
    const mutant = mutate(PUBLISH);
    assert.notEqual(mutant, PUBLISH);
    assert.match(chainProblems(mutant).join("\n"), expected);
  });
}

test("C135: the tag input is checked by the first step, before any step uses it, and a tag with a command in it fails", (t) => {
  const steps = parseSteps(PUBLISH);
  assert.equal(steps[0].name, TAG_STEP);
  assert.equal(steps[0].uses, null);
  const cwd = tmpDir(t);
  for (const tag of ["v2.0.0", "v10.20.30"]) assert.equal(runScript(stepNamed(PUBLISH, TAG_STEP).run, { cwd, env: { TAG: tag } }).code, 0, tag);
  for (const tag of ["v1.0.0; id", "v1.0.0\nid", "v1.0.0\n", "v1.0.0$(touch injected)", "v1.0.0`touch injected`", "v1.0.0 && touch injected", "1.0.0", "v1.0", "v1.0.0-rc.1", "v1.0.0 ", " v1.0.0", "V1.0.0", ""]) {
    const result = runScript(stepNamed(PUBLISH, TAG_STEP).run, { cwd, env: { TAG: tag } });
    assert.notEqual(result.code, 0, JSON.stringify(tag));
    assert.match(result.out, /the tag input must be a plain version tag such as v2\.0\.0/);
  }
  assert.equal(existsSync(join(cwd, "injected")), false);
});

test("C135: the tag reaches the job through one environment variable and no step writes inputs.tag into a script", () => {
  assert.match(PUBLISH, /^ {4}env:\n {6}TAG: \$\{\{ inputs\.tag \}\}$/m);
  assert.deepEqual(PUBLISH.split("\n").filter((line) => line.includes("inputs.tag")), ["      TAG: ${{ inputs.tag }}"]);
});

test("the tag is the package version, and a tag of another version stops the job", (t) => {
  const script = stepNamed(PUBLISH, VERSION_STEP).run;
  const cwd = writeFiles(tmpDir(t), { "package.json": '{"name":"@ctxr/calmer","version":"2.0.0"}\n' });
  assert.equal(runScript(script, { cwd, env: { TAG: "v2.0.0" } }).code, 0);
  const wrong = runScript(script, { cwd, env: { TAG: "v2.0.1" } });
  assert.notEqual(wrong.code, 0);
  assert.match(wrong.out, /tag v2\.0\.1 does not match package\.json version 2\.0\.0/);
});

test("C135: no workflow of the repository holds a token, and only release.yml and publish.yml exist", () => {
  assert.deepEqual(workflowNames(), ["publish.yml", "release.yml"]);
  for (const name of workflowNames()) {
    assert.doesNotMatch(workflowText(name), /NODE_AUTH_TOKEN|NPM_TOKEN|secrets\./, name);
    for (const line of workflowText(name).split("\n").filter((entry) => /^\s*-?\s*uses:/.test(entry))) assert.match(line, /@[0-9a-f]{40}$/, `${name}: ${line.trim()}`);
  }
});

test("publish.yml starts only by hand, runs in the npm environment and holds only contents read and id-token write", () => {
  assert.match(PUBLISH, /^on:\n {2}workflow_dispatch:\n {4}inputs:\n {6}tag:\n(?: {8}.+\n)+\npermissions:\n {2}contents: read\n {2}id-token: write\n/m);
  assert.match(PUBLISH, /^ {4}environment: npm$/m);
  assert.equal(PUBLISH.match(/permissions:/g).length, 2);
  assert.doesNotMatch(PUBLISH, /: write(?!\n)|write-all|contents: write/);
});

const PACK_STEP = "Pack the tarball and compare it with the record of the matrix";
const PUBLISH_STEP = "Publish the checked tarball";
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

const PACKAGE = {
  "package.json": `${JSON.stringify({ name: "@ctxr/fixture", version: "2.0.0", files: ["lib"], scripts: { prepack: "node -e \"require('fs').writeFileSync('prepack-ran','x')\"" } })}\n`,
  "lib/a.mjs": "export const a = 1;\n",
  "lib/b.mjs": "export const b = 2;\n",
};

function packageRepo(t) {
  const matrix = [{ name: "tarball", total: 3, failed: 0, skipped: 0, files: Object.entries(PACKAGE).map(([path, content]) => ({ path, sha256: sha256(content) })) }];
  const root = makeRepo(t, { ...PACKAGE, "evidence/release.json": `${JSON.stringify({ v: 1, matrix })}\n` });
  for (const folder of ["gate", "release"]) cpSync(join(REPO_ROOT, "tests/tools", folder), join(root, "tests/tools", folder), { recursive: true });
  commitAll(root, "the tools");
  return root;
}

const npmEnv = (temp) => ({ RUNNER_TEMP: temp, HOME: temp, npm_config_cache: join(temp, "cache"), npm_config_update_notifier: "false", npm_config_loglevel: "error" });

test("C136: the pack step as written packs without scripts and passes when the tarball is the one that the matrix recorded", (t) => {
  const root = packageRepo(t);
  const temp = tmpDir(t, "runner-");
  const result = runScript(stepNamed(PUBLISH, PACK_STEP).run, { cwd: root, env: npmEnv(temp) });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, "ok: tarball against the record\n");
  assert.equal(existsSync(join(root, "prepack-ran")), false);
  assert.equal(JSON.parse(readFileSync(join(temp, "pack.json"), "utf8"))[0].filename, "ctxr-fixture-2.0.0.tgz");
});

test("C136: the pack step as written fails when one byte of one file differs from what the matrix packed", (t) => {
  const root = packageRepo(t);
  writeFileSync(join(root, "lib/b.mjs"), "export const b = 3;\n");
  commitAll(root, "one changed byte");
  const result = runScript(stepNamed(PUBLISH, PACK_STEP).run, { cwd: root, env: npmEnv(tmpDir(t, "runner-")) });
  assert.equal(result.code, 1);
  assert.equal(result.err, "lib/b.mjs in the tarball differs from the file that the matrix packed\n");
  assert.equal(result.out, "");
});

function fakeNpm(t, exit, version = "11.5.1") {
  const bin = tmpDir(t, "bin-");
  writeFileSync(join(bin, "npm"), `#!/bin/sh\nif [ "$1" = "--version" ]; then echo ${version}; exit 0; fi\necho "$@" >> "$RUNNER_TEMP/npm-calls"\nexit ${exit}\n`);
  chmodSync(join(bin, "npm"), 0o755);
  const temp = tmpDir(t, "runner-");
  mkdirSync(temp, { recursive: true });
  writeFileSync(join(temp, "pack.json"), '[{"filename":"ctxr-fixture-2.0.0.tgz"}]\n');
  return { temp, env: { RUNNER_TEMP: temp, PATH: `${bin}:${process.env.PATH}` } };
}

test("C136: the publish step publishes exactly the packed tarball, with provenance and without scripts", (t) => {
  const { temp, env } = fakeNpm(t, 0);
  const result = runScript(stepNamed(PUBLISH, PUBLISH_STEP).run, { cwd: tmpDir(t), env });
  assert.equal(result.code, 0, result.err);
  assert.equal(readFileSync(join(temp, "npm-calls"), "utf8"), `publish --provenance --access public --ignore-scripts ${join(temp, "ctxr-fixture-2.0.0.tgz")}\n`);
});

test("a publish that npm refuses ends the publish step with a plain message that names the npm it ran with and no single cause", (t) => {
  const { env } = fakeNpm(t, 1, "11.6.0");
  const result = runScript(stepNamed(PUBLISH, PUBLISH_STEP).run, { cwd: tmpDir(t), env });
  assert.equal(result.code, 1);
  assert.equal(result.out, "npm refused the publish with npm 11.6.0: read the npm error above; if it says that the package has no trusted publisher, the owner adds one for this workflow and the npm environment (owner step 3); then the owner dispatches this workflow again\n");
});

for (const [version, accepted] of [["11.5.1", true], ["11.10.0", true], ["12.0.0", true], ["11.5.0", false], ["11.4.9", false], ["10.9.2", false]]) {
  test(`the npm version step ${accepted ? "accepts" : "refuses"} npm ${version}`, (t) => {
    const { env } = fakeNpm(t, 0, version);
    const result = runScript(stepNamed(PUBLISH, NPM_STEP).run, { cwd: tmpDir(t), env });
    assert.equal(result.code, accepted ? 0 : 1, result.err);
    assert.equal(result.out, accepted ? "" : `trusted publishing needs npm 11.5.1 or later, and this runner has npm ${version}\n`);
  });
}
