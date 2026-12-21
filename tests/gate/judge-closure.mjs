import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { REPO_ROOT } from "./helpers.mjs";

const SCRIPTS = "plugins/calmer/skills/calmer/scripts";
export const RECORD_PORT = "e2e/clients/record-port.mjs";
export const IN_THE_GATE_DIGEST = Object.freeze([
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
export const VALIDATE_RELEASE = Object.freeze([
  `${SCRIPTS}/commands/validate-release.mjs`,
  `${SCRIPTS}/commands/validate-release/release.mjs`,
  `${SCRIPTS}/commands/validate-release/docs-readme.mjs`,
]);

const IMPORT = /(?:import|export)\s[^'"`;]*?from\s*["']([^"']+)["']|import\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
const GUARD = /\bconst\s+GUARD\s*=\s*["']([^"']+\.mjs)["']/g;
const LITERAL = /["'`]([^"'`\n]+)["'`]/g;
const INTERPOLATION = /\$\{[^}]*\}/g;
const PRODUCT_CODE = /^plugins\//;
const OPENSPEC_CHANGES = /^openspec\/changes\//;

const isFile = (root, path) => existsSync(join(root, path)) && statSync(join(root, path)).isFile();
const textOf = (root, file) => readFileSync(join(root, file), "utf8");

export const trackedFiles = (root = REPO_ROOT) => execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);

function edgesOf(root, file) {
  const text = textOf(root, file);
  const imported = [...text.matchAll(IMPORT)].map(([, from, bare, dynamic]) => from ?? bare ?? dynamic).filter((spec) => spec.startsWith("."));
  const guards = [...text.matchAll(GUARD)].map(([, path]) => path);
  return [...imported.map((spec) => join(dirname(file), spec)), ...guards];
}

export function closureOf(roots, root = REPO_ROOT) {
  const seen = new Set();
  const pending = [...roots];
  for (let file = pending.pop(); file !== undefined; file = pending.pop()) {
    if (seen.has(file) || !isFile(root, file)) continue;
    seen.add(file);
    if (file.endsWith(".mjs")) pending.push(...edgesOf(root, file));
  }
  return [...seen].sort();
}

const judgesOf = (roots) => closureOf(roots).filter((path) => !PRODUCT_CODE.test(path));
export const gateJudges = () => judgesOf(IN_THE_GATE_DIGEST);
export const releaseJudges = () => judgesOf(VALIDATE_RELEASE);
export const everyJudge = () => [...new Set([...gateJudges(), ...releaseJudges(), ...VALIDATE_RELEASE])].sort();

function candidatesOf(root, file) {
  const literals = [...new Set([...textOf(root, file).matchAll(LITERAL)].map(([, text]) => text.replace(INTERPOLATION, "")))].filter(Boolean);
  const folders = literals.filter((literal) => !/\.[a-z]+$/i.test(literal));
  const joined = folders.flatMap((folder) => literals.map((tail) => join(folder, tail.replace(/^\//, ""))));
  return [...literals, ...literals.map((literal) => join(dirname(file), literal)), ...joined].map((path) => normalize(path));
}

export function literalReads(files, root = REPO_ROOT) {
  const reads = new Map();
  for (const file of files.filter((path) => path.endsWith(".mjs"))) {
    for (const path of candidatesOf(root, file)) {
      if (!reads.has(path)) reads.set(path, file);
    }
  }
  return reads;
}

export function dataFilesRead(files, tracked, root = REPO_ROOT) {
  const reads = literalReads(files, root);
  const isData = (path) => !path.endsWith(".mjs") && !PRODUCT_CODE.test(path) && !OPENSPEC_CHANGES.test(path);
  return tracked.filter((path) => isData(path) && reads.has(path)).sort();
}
