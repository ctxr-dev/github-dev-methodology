import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";

const REPO_ROOT = resolve(import.meta.dirname, "..", "..");
const SHA_PIN = /@[0-9a-f]{40}(?:\s|$)/;
const TAG_PATTERN = "^v[0-9]+\\.[0-9]+\\.[0-9]+$";
const TAG_REFERENCE = /\$\{\{\s*(?:github\.event\.)?inputs\.tag\s*\}\}/;
const TAG_ENV_LINE = /^\s*[A-Z][A-Z0-9_]*:\s*\$\{\{\s*(?:github\.event\.)?inputs\.tag\s*\}\}\s*$/;
const REQUIRED_PERMISSIONS = "contents: read, id-token: write";

function onKeys(lines) {
  const start = lines.findIndex((line) => /^on:\s*$/.test(line));
  if (start === -1) return [];
  const keys = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break;
    const match = /^ {2}([A-Za-z_]+):/.exec(line);
    if (match) keys.push(match[1]);
  }
  return keys;
}

function permissionBlocks(lines) {
  const blocks = [];
  lines.forEach((line, index) => {
    const header = /^(\s*)permissions:\s*$/.exec(line);
    if (!header) return;
    const entries = [];
    for (const next of lines.slice(index + 1)) {
      const match = /^(\s+)([a-z-]+):\s*([a-z]+)\s*$/.exec(next);
      if (!match || match[1].length <= header[1].length) break;
      entries.push(`${match[2]}: ${match[3]}`);
    }
    blocks.push(entries.sort().join(", "));
  });
  return blocks;
}

export function publishProblems(text) {
  const lines = text.split("\n");
  const problems = [];
  const triggers = onKeys(lines);
  if (triggers.join() !== "workflow_dispatch") problems.push(`trigger: only workflow_dispatch may start publish.yml, found ${triggers.join(", ") || "none"}`);
  if (!/^\s+tag:\s*$/m.test(text)) problems.push("trigger: workflow_dispatch needs the input tag");
  const blocks = permissionBlocks(lines);
  if (blocks.length === 0 || blocks.some((block) => block !== REQUIRED_PERMISSIONS)) problems.push(`permissions: every block must be exactly ${REQUIRED_PERMISSIONS}`);
  if (lines.some((line) => /^\s*permissions:\s*\S/.test(line))) problems.push("permissions: write the permissions as a block, not inline");
  if (!/^\s*environment:\s*npm\s*$/m.test(text)) problems.push("environment: the job must run in the npm environment");
  for (const line of lines.filter((entry) => /^\s*-?\s*uses:/.test(entry))) {
    if (!SHA_PIN.test(line)) problems.push(`pinned: uses must name a full commit SHA: ${line.trim()}`);
  }
  for (const line of lines.filter((entry) => TAG_REFERENCE.test(entry))) {
    if (!TAG_ENV_LINE.test(line)) problems.push(`inputs.tag may only be passed in an environment variable: ${line.trim()}`);
  }
  if (!lines.some((line) => TAG_ENV_LINE.test(line))) problems.push("inputs.tag must reach the job through an environment variable");
  if (!text.includes(TAG_PATTERN)) problems.push(`tag check: the tag must be checked against ${TAG_PATTERN} before any step uses it`);
  if (/NODE_AUTH_TOKEN|NPM_TOKEN|secrets\./.test(text)) problems.push("token: no token or secret may exist in publish.yml");
  if (!text.includes("npm pack --ignore-scripts")) problems.push("pack: the job must run npm pack --ignore-scripts");
  const publish = lines.find((line) => /\bnpm publish\b/.test(line));
  if (publish === undefined) problems.push("publish: the job must run npm publish");
  else for (const flag of ["--provenance", "--access public", "--ignore-scripts"]) {
    if (!publish.includes(flag)) problems.push(`publish: npm publish needs ${flag}`);
  }
  return problems;
}

const SHA = "0123456789abcdef0123456789abcdef01234567";
const GOOD = `name: publish
on:
  workflow_dispatch:
    inputs:
      tag:
        description: The release tag
        required: true
permissions:
  contents: read
  id-token: write
jobs:
  publish:
    runs-on: ubuntu-latest
    environment: npm
    permissions:
      contents: read
      id-token: write
    env:
      TAG: \${{ inputs.tag }}
    steps:
      - name: Check the tag
        run: |
          [[ "$TAG" =~ ${TAG_PATTERN} ]]
      - uses: actions/checkout@${SHA}
        with:
          ref: refs/tags/\${{ env.TAG }}
      - run: npm pack --ignore-scripts
      - run: npm publish --provenance --access public --ignore-scripts ./package.tgz
`;

const MUTANTS = [
  ["a push trigger", (text) => text.replace("on:\n  workflow_dispatch:", "on:\n  push:\n  workflow_dispatch:"), /trigger: only workflow_dispatch/],
  ["a missing tag input", (text) => text.replace("      tag:\n", "      version:\n"), /needs the input tag/],
  ["write access to contents", (text) => text.replace("contents: read", "contents: write"), /permissions: every block/],
  ["inline permissions", (text) => text.replace("permissions:\n  contents: read\n  id-token: write\njobs", "permissions: write-all\njobs"), /permissions: write the permissions as a block/],
  ["no npm environment", (text) => text.replace("    environment: npm\n", ""), /environment: the job/],
  ["an unpinned action", (text) => text.replace(`@${SHA}`, "@v4"), /pinned: uses must name a full commit SHA/],
  ["the tag inside a script", (text) => text.replace("npm pack --ignore-scripts", "echo ${{ inputs.tag }}"), /inputs\.tag may only be passed in an environment variable/],
  ["no environment variable for the tag", (text) => text.replace("      TAG: ${{ inputs.tag }}\n", "      TAG: v1.0.0\n"), /must reach the job through an environment variable/],
  ["no tag check", (text) => text.replace(`[[ "$TAG" =~ ${TAG_PATTERN} ]]`, "true"), /tag check/],
  ["a token", (text) => text.replace("    env:\n", "    env:\n      NODE_AUTH_TOKEN: x\n"), /token: no token/],
  ["no pack step", (text) => text.replace("npm pack --ignore-scripts", "true"), /pack: the job/],
  ["no provenance", (text) => text.replace("--provenance ", ""), /publish: npm publish needs --provenance/],
  ["scripts enabled on publish", (text) => text.replace(" --ignore-scripts ./package.tgz", " ./package.tgz"), /publish: npm publish needs --ignore-scripts/],
  ["no publish", (text) => text.replace(/npm publish[^\n]*/, "true"), /publish: the job must run npm publish/],
];

test("a workflow that follows the plan has no problems", () => {
  assert.deepEqual(publishProblems(GOOD), []);
});

for (const [name, mutate, expected] of MUTANTS) {
  test(`publish.yml with ${name} is refused`, () => {
    const mutant = mutate(GOOD);
    assert.notEqual(mutant, GOOD);
    assert.match(publishProblems(mutant).join("\n"), expected);
  });
}

test("the publish.yml of this repository, once it exists, follows the same rules", () => {
  const path = join(REPO_ROOT, ".github", "workflows", "publish.yml");
  if (existsSync(path)) assert.deepEqual(publishProblems(readFileSync(path, "utf8")), []);
});
