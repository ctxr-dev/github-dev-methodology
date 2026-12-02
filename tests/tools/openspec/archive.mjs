import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  buildReceipt, changeDigests, check as checkReceipts, listSpecDigests, receiptPath, writeReceipt,
} from "./guards/receipts.mjs";
import { listChanges, specFiles } from "./lib/changes.mjs";
import { findingsOf } from "./lib/data-error.mjs";
import { LockedToolError, lockedBinary } from "./lib/locked-tools.mjs";
import { loadOwnershipFile } from "./lib/ownership.mjs";
import { blocksOfKinds, parseSpecText, requirementEntries } from "./lib/spec-text.mjs";
import { ambientEnv, run as runProgram } from "./regen.mjs";

const GUARD_NAMES = ["delta-lint", "fingerprint", "disjoint", "refs", "ledger"];
const OPTIONAL_GUARDS = new Set(["fingerprint"]);
const DEFAULT_GUARDS_DIR = join(dirname(fileURLToPath(import.meta.url)), "guards");
const KEBAB_CASE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TASK_LINE = /^\s*(?:[-*+]|\d{1,9}[.)])\s+\[(.?)\](?![([])\s*(.*)/;
const OUTPUT_TAIL_LINES = 40;
const USAGE = "usage: node tests/tools/openspec/cli.mjs archive <change>";

export class ArchiveRefused extends Error {
  constructor(failures) {
    super(failures.join("\n"));
    this.name = "ArchiveRefused";
    this.failures = failures;
  }
}

const tail = (output) => output.trimEnd().split("\n").slice(-OUTPUT_TAIL_LINES).join("\n");

function gitEnv() {
  const env = ambientEnv();
  for (const key of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"]) delete env[key];
  return env;
}

function runGit(root, args) {
  return runProgram("git", args, { cwd: root, env: gitEnv() });
}

function runOpenspec(bin, root, args) {
  return runProgram(bin, args, { cwd: root, env: ambientEnv() });
}

function failedRun(result, what) {
  const reason = result.error ? `could not run: ${result.error.message}` : `failed (exit ${result.status})`;
  return `${what} ${reason}\n${tail(result.output)}`;
}

function structuralFailures(root, change) {
  if (!KEBAB_CASE.test(change)) return [`change name must be kebab-case: "${change}"`];
  const { active, archived } = listChanges(root);
  if (archived.some(({ id }) => id === change) || existsSync(receiptPath(root, change))) {
    return [`change ${change} is already archived`];
  }
  return active.some(({ id }) => id === change) ? [] : [`change ${change} is not an active change`];
}

function openspecVersion(bin, root) {
  const result = runOpenspec(bin, root, ["--version"]);
  if (result.error) throw new ArchiveRefused([`openspec binary is missing or not runnable: ${bin}`]);
  return result.output.trim();
}

function dirtyTree(root) {
  const result = runGit(root, ["status", "--porcelain", "--untracked-files=all", "--", "openspec"]);
  if (result.error || result.status !== 0) return [failedRun(result, `git status in ${root}`)];
  const lines = result.output.split("\n").filter(Boolean);
  return lines.length === 0 ? [] : [`openspec/ has uncommitted changes, commit or restore them first:\n${lines.join("\n")}`];
}

function openTasks(changeDir) {
  const file = join(changeDir, "tasks.md");
  if (!existsSync(file)) return [];
  const open = readFileSync(file, "utf8").split("\n")
    .map((line) => line.match(TASK_LINE))
    .filter((match) => match && match[1].toLowerCase() !== "x");
  if (open.length === 0) return [];
  return [`${open.length} unchecked ${open.length === 1 ? "task" : "tasks"} in tasks.md, the first is "${open[0][2].trim()}"`];
}

function orderFailures(root, change) {
  return findingsOf(async () => {
    const { needs } = loadOwnershipFile(root, change);
    const active = new Set(listChanges(root).active.map(({ id }) => id));
    return needs
      .filter((need) => active.has(need))
      .map((need) => `${need} is in the needs list of ${change} and is still active, archive it first`);
  });
}

function validateFailures(root, name, type, openspecBin) {
  const args = ["validate", name, "--strict", "--type", type];
  const result = runOpenspec(openspecBin, root, args);
  return result.status === 0 ? [] : [failedRun(result, `openspec ${args.join(" ")}`)];
}

async function loadGuards(guardsDir) {
  const guards = [];
  for (const name of GUARD_NAMES) {
    const file = join(guardsDir, `${name}.mjs`);
    if (existsSync(file)) {
      guards.push({ name, file });
    } else if (!OPTIONAL_GUARDS.has(name)) {
      guards.push({ name, file, missing: true });
    }
  }
  return guards;
}

async function runGuard({ file, missing }, context) {
  if (missing) return [`the guard file ${file} is missing`];
  try {
    const { check } = await import(pathToFileURL(file).href);
    return typeof check === "function" ? await check(context) : [`${file} exports no check function`];
  } catch (error) {
    return [`the guard threw: ${error.message}`];
  }
}

async function preArchiveChecks(context) {
  const { root, change, guardsDir, openspecBin } = context;
  const checks = [];
  const failures = [];
  const record = (name, found) => {
    checks.push(name);
    failures.push(...found.map((message) => `${name}: ${message}`));
  };
  record("tree", dirtyTree(root));
  record("tasks", openTasks(join(root, "openspec", "changes", change)));
  for (const guard of await loadGuards(guardsDir)) record(guard.name, await runGuard(guard, context));
  record("receipts", await checkReceipts({ root }));
  record("order", await orderFailures(root, change));
  record("validate", validateFailures(root, change, "change", openspecBin));
  return { checks, failures };
}

const blockText = (doc, block) => doc.lines.slice(block.headerIndex, block.end).join("\n").trimEnd();

function readDelta({ capability, file }) {
  const doc = parseSpecText(readFileSync(file, "utf8"));
  const written = blocksOfKinds(doc, ["added", "modified"]).map(({ kind, block }) => ({
    kind: kind.toUpperCase(), name: block.name, text: blockText(doc, block),
  }));
  const removed = requirementEntries(doc).filter(({ kind }) => kind === "removed").map(({ name }) => name);
  return { capability, written, removed };
}

function mainBlocks(root, capability) {
  const file = join(root, "openspec", "specs", capability, "spec.md");
  if (!existsSync(file)) return new Map();
  const doc = parseSpecText(readFileSync(file, "utf8"));
  return new Map(blocksOfKinds(doc, ["requirements"]).map(({ block }) => [block.name, blockText(doc, block)]));
}

function specFailures(root, { capability, written, removed }) {
  const main = mainBlocks(root, capability);
  const failures = [];
  for (const { kind, name, text } of written) {
    if (!main.has(name)) failures.push(`${capability}: the ${kind} requirement "${name}" is not in the main spec`);
    else if (main.get(name) !== text) failures.push(`${capability}: the ${kind} requirement "${name}" differs from the delta`);
  }
  for (const name of removed.filter((candidate) => main.has(candidate))) {
    failures.push(`${capability}: the REMOVED requirement "${name}" is still in the main spec`);
  }
  return failures;
}

function mergedSpecFailures(root, deltas, openspecBin) {
  const reread = deltas.flatMap((delta) => specFailures(root, delta));
  if (reread.length > 0) return reread;
  return deltas.flatMap(({ capability }) => validateFailures(root, capability, "spec", openspecBin));
}

function rollback(root) {
  const steps = [
    ["restore", "--source=HEAD", "--staged", "--worktree", "--", "openspec"],
    ["clean", "-fd", "--", "openspec"],
  ];
  for (const args of steps) {
    const result = runGit(root, args);
    if (result.error || result.status !== 0) {
      return [`restore: ${failedRun(result, `git ${args.join(" ")}`)}\nrestore openspec/ by hand`];
    }
  }
  return [];
}

async function archiveAndRecord({ root, change, openspecBin }, { version, checks, now, deltas, digests }) {
  const specsBefore = listSpecDigests(root);
  const result = runOpenspec(openspecBin, root, ["archive", change, "--yes"]);
  if (result.error || result.status !== 0) return { failures: [failedRun(result, `archive: openspec archive ${change} --yes`)] };
  const folder = listChanges(root).archived.find(({ id }) => id === change);
  if (!folder) return { failures: [`archive: openspec archive ${change} --yes exited 0 and left no archived folder for ${change}`] };
  const specs = mergedSpecFailures(root, deltas, openspecBin).map((message) => `specs: ${message}`);
  if (specs.length > 0) return { failures: specs };
  const receipt = buildReceipt({
    change, openspec: version, time: now().toISOString(), ...digests, checks: [...checks, "specs"],
    specsBefore, specsAfter: listSpecDigests(root),
  });
  writeReceipt(root, receipt);
  const chain = (await checkReceipts({ root })).map((message) => `receipts: ${message}`);
  return chain.length > 0 ? { failures: chain } : { archivedAs: basename(folder.dir), receipt, failures: [] };
}

function lockedOpenspec(root, env) {
  try {
    return lockedBinary(root, "openspec", env);
  } catch (error) {
    if (error instanceof LockedToolError) throw new ArchiveRefused([error.message]);
    throw error;
  }
}

export async function archive({
  root, change, openspecBin, env = process.env, guardsDir = DEFAULT_GUARDS_DIR, now = () => new Date(),
}) {
  const structural = structuralFailures(root, change);
  if (structural.length > 0) throw new ArchiveRefused(structural);
  const bin = openspecBin ?? lockedOpenspec(root, env);
  const version = openspecVersion(bin, root);
  const context = { root, change, openspecBin: bin, guardsDir };
  const { checks, failures } = await preArchiveChecks(context);
  if (failures.length > 0) throw new ArchiveRefused(failures);
  const changeDir = join(root, "openspec", "changes", change);
  const deltas = specFiles(join(changeDir, "specs")).map(readDelta);
  const outcome = await archiveAndRecord(context, {
    version, checks, now, deltas, digests: changeDigests(changeDir),
  });
  if (outcome.failures.length > 0) throw new ArchiveRefused([...outcome.failures, ...rollback(root)]);
  return { archivedAs: outcome.archivedAs, receipt: outcome.receipt };
}

export async function run(args, {
  root = process.cwd(), env = process.env, openspecBin, guardsDir, now,
  stdout = console.log, stderr = console.error,
} = {}) {
  if (args.length !== 1 || args[0].startsWith("-")) {
    stderr(USAGE);
    return 64;
  }
  try {
    const { archivedAs, receipt } = await archive({ root, change: args[0], openspecBin, env, guardsDir, now });
    stdout(`archived ${receipt.change} as ${archivedAs}`);
    stdout(`receipt openspec/receipts/${receipt.change}.json`);
    return 0;
  } catch (error) {
    if (!(error instanceof ArchiveRefused)) throw error;
    stderr(`archive refused: ${args[0]}`);
    for (const failure of error.failures) stderr(`- ${failure}`);
    return 1;
  }
}
