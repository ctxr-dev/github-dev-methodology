import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { REPO } from "../tools/classify-operations.mjs";
import { ownerMergeHits } from "../tools/gate/owner-merge.mjs";
import { put, tempDir } from "./helpers.mjs";

const SCRIPTS = "plugins/calmer/skills/calmer/scripts";
const RECORD_PORT = "e2e/clients/record-port.mjs";
const IN_THE_GATE_DIGEST = Object.freeze([
  RECORD_PORT,
  "e2e/clients/run.mjs",
  "e2e/live/run.mjs",
  "evals/run.mjs",
  "tests/mutation/run.mjs",
  "tests/mutation/lib/execute.mjs",
  "tests/mutation/lib/report.mjs",
  "tests/tools/gate/record.mjs",
  "tests/tools/gate/matrix.mjs",
  "tests/tools/gate/steps.mjs",
  "tests/tools/gate/verify.mjs",
  "tests/tools/release/integrity.mjs",
]);
const VALIDATE_RELEASE = Object.freeze([
  `${SCRIPTS}/commands/validate-release.mjs`,
  `${SCRIPTS}/commands/validate-release/release.mjs`,
  `${SCRIPTS}/commands/validate-release/docs-readme.mjs`,
]);
const JUDGES_NO_ENTRY_NAMES = Object.freeze([
  "e2e/clients/checks.mjs",
  "e2e/clients/prove.mjs",
  "e2e/live/scenarios/queue.mjs",
  "e2e/live/shapes.mjs",
  "evals/graders/controls.mjs",
  "evals/graders/g1.mjs",
  "evals/cases/judge.mjs",
  "tests/tools/secrets/readers/yaml-subset.mjs",
]);
const JUDGES_THE_RELEASE_CODE_LOADS = Object.freeze([
  "tests/release/lib/changelog.mjs",
  "tests/release/lib/integrity.mjs",
  "tests/release/lib/problems.mjs",
  "tests/docs/lib/problems.mjs",
]);
const IMPORT = /(?:import|export)\s[^'"`;]*?from\s*["']([^"']+)["']|import\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
const GUARD = /\bconst\s+GUARD\s*=\s*["']([^"']+\.mjs)["']/g;

const readJson = (path) => JSON.parse(readFileSync(join(REPO, path), "utf8"));
const ownerMerge = () => readJson("openspec/ownership/_lists.json").ownerMerge;
const gatePrefixes = () => readJson("openspec/ownership/process-tooling.json").prefixes;
const tracked = () => execFileSync("git", ["ls-files"], { cwd: REPO, encoding: "utf8" }).split("\n").filter(Boolean);
const covers = (prefix, path) => path === prefix || path.startsWith(`${prefix}/`);
const offTheList = (patterns, paths) => paths.filter((path) => ownerMergeHits(patterns, [path]).length === 0);
const outsideThePrefixes = (prefixes, paths) => paths.filter((path) => !prefixes.some((prefix) => covers(prefix, path)));
const deadPrefixes = (prefixes, files) => prefixes.filter((prefix) => !files.some((file) => covers(prefix, file)));
const isFile = (root, path) => existsSync(join(root, path)) && statSync(join(root, path)).isFile();
const productCode = (path) => path.startsWith("plugins/");

function edgesOf(root, file) {
  const text = readFileSync(join(root, file), "utf8");
  const imported = [...text.matchAll(IMPORT)].map(([, from, bare, dynamic]) => from ?? bare ?? dynamic).filter((spec) => spec.startsWith("."));
  const guards = [...text.matchAll(GUARD)].map(([, path]) => path);
  return [...imported.map((spec) => join(dirname(file), spec)), ...guards];
}

function closureOf(roots, root = REPO) {
  const seen = new Set();
  const pending = [...roots];
  for (let file = pending.pop(); file !== undefined; file = pending.pop()) {
    if (seen.has(file) || !isFile(root, file)) continue;
    seen.add(file);
    if (file.endsWith(".mjs")) pending.push(...edgesOf(root, file));
  }
  return [...seen].sort();
}

const judgesOf = (roots) => closureOf(roots).filter((path) => !productCode(path));
const gateJudges = () => judgesOf(IN_THE_GATE_DIGEST);
const releaseJudges = () => judgesOf(VALIDATE_RELEASE);
const everyJudge = () => [...new Set([...gateJudges(), ...releaseJudges(), ...VALIDATE_RELEASE])].sort();

test("every file that writes a section of the release record or judges it is on the owner-merge list", () => {
  assert.deepEqual(offTheList(ownerMerge(), everyJudge()), []);
});

test("every file that writes a section of the release record or judges it, except the validate-release code, is under a gate prefix of process-tooling", () => {
  assert.deepEqual(outsideThePrefixes(gatePrefixes(), gateJudges()), []);
});

test("every file that the completeness check names is tracked", () => {
  const files = new Set(tracked());
  assert.deepEqual(everyJudge().filter((path) => !files.has(path)), []);
});

test("no gate prefix of process-tooling matches zero tracked files", () => {
  assert.deepEqual(deadPrefixes(gatePrefixes(), tracked()), []);
});

test("the closure reaches the judges that no entry names, and those that the validate-release code loads by a path in a constant", () => {
  assert.deepEqual(JUDGES_NO_ENTRY_NAMES.filter((path) => !gateJudges().includes(path)), []);
  assert.deepEqual(JUDGES_THE_RELEASE_CODE_LOADS.filter((path) => !releaseJudges().includes(path)), []);
});

test("the import reader follows import, export-from, bare import, literal dynamic import and a GUARD path, and skips packages and missing files", () => {
  const root = tempDir("closure-");
  put(root, "a.mjs", 'import { x } from "./b.mjs";\nexport * from "./c.mjs";\nimport "./d.mjs";\nawait import("./e.mjs");\nimport fs from "node:fs";\nimport "./missing.mjs";\nconst GUARD = "g/guard.mjs";\n');
  for (const name of ["b", "c", "d", "e"]) put(root, `${name}.mjs`, "export const value = 1;\n");
  put(root, "g/guard.mjs", 'import "../f.mjs";\n');
  put(root, "f.mjs", "export {};\n");
  assert.deepEqual(closureOf(["a.mjs"], root), ["a.mjs", "b.mjs", "c.mjs", "d.mjs", "e.mjs", "f.mjs", "g/guard.mjs"]);
});

test("a gutted judge is a hit of the owner-merge list, so its change merges only by the owner", () => {
  const hits = ownerMergeHits(ownerMerge(), [...JUDGES_NO_ENTRY_NAMES, ...JUDGES_THE_RELEASE_CODE_LOADS]);
  assert.deepEqual(hits.map((hit) => hit.path ?? hit).sort(), [...JUDGES_NO_ENTRY_NAMES, ...JUDGES_THE_RELEASE_CODE_LOADS].sort());
});

test("the completeness check names the record port when its entry is removed from the owner-merge list", () => {
  const without = ownerMerge().filter((pattern) => pattern !== RECORD_PORT);
  assert.deepEqual(offTheList(without, everyJudge()), [RECORD_PORT]);
});

test("the completeness check names a judge that only an import reaches when its patterns are removed from the owner-merge list", () => {
  for (const judge of [...JUDGES_NO_ENTRY_NAMES, ...JUDGES_THE_RELEASE_CODE_LOADS]) {
    const without = ownerMerge().filter((pattern) => ownerMergeHits([pattern], [judge]).length === 0);
    assert.ok(offTheList(without, everyJudge()).includes(judge), judge);
  }
});

test("the completeness check names a judge that only an import reaches when its prefix is removed from the gate prefixes", () => {
  for (const judge of JUDGES_NO_ENTRY_NAMES) {
    const without = gatePrefixes().filter((prefix) => !covers(prefix, judge));
    assert.ok(outsideThePrefixes(without, gateJudges()).includes(judge), judge);
  }
});

test("the completeness check names the mutation library when its prefix is removed from the gate prefixes", () => {
  const without = gatePrefixes().filter((prefix) => prefix !== "tests/mutation/lib");
  assert.deepEqual(outsideThePrefixes(without, IN_THE_GATE_DIGEST), ["tests/mutation/lib/execute.mjs", "tests/mutation/lib/report.mjs"]);
});

test("the dead-prefix check names a gate prefix for a workflow file that does not exist", () => {
  assert.deepEqual(deadPrefixes([...gatePrefixes(), ".github/workflows/ci.yml"], tracked()), [".github/workflows/ci.yml"]);
});
