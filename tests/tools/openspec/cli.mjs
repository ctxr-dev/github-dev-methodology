import { readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runMain } from "../gate/cli.mjs";
import { run as runArchive } from "./archive.mjs";
import { run as runBase } from "./guards/fingerprint.mjs";
import { LockedToolError, lockedBinary } from "./lib/locked-tools.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_GUARDS_DIR = join(HERE, "guards");
export const TREE_GUARDS = ["delta-lint", "disjoint", "fingerprint", "ledger", "pin", "receipts", "refs", "validate"];
export const OUT_OF_TREE_CHECK = ["prefix", "skills-exclusion"];
const TOOL_OF_GUARD = { pin: "openspec", validate: "openspec", "skills-exclusion": "skills" };
const USAGE = "usage: cli.mjs check | guard <name> [--base <ref>] [--branch <name>] [--change <id>] | archive <change> | base <change>";

function guardNames(guardsDir) {
  return readdirSync(guardsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".mjs"))
    .map((entry) => entry.name.slice(0, -".mjs".length))
    .sort();
}

function guardOptions(root, name, flags, env) {
  const tool = TOOL_OF_GUARD[name];
  const binaries = tool === undefined ? {} : { [`${tool}Bin`]: lockedBinary(root, tool, env) };
  return { root, ...binaries, ...flags };
}

async function runGuard({ guardsDir, name, root, flags = {}, env }) {
  try {
    const options = guardOptions(root, name, flags, env);
    const module = await import(pathToFileURL(join(guardsDir, `${name}.mjs`)).href);
    if (typeof module.check !== "function") return [`${name}.mjs exports no check function`];
    return await module.check(options);
  } catch (error) {
    if (error instanceof LockedToolError) return [error.message];
    throw error;
  }
}

function parseFlags(args) {
  const flags = {};
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index]?.replace(/^--/, "");
    if (!["base", "branch", "change"].includes(key) || args[index + 1] === undefined) return null;
    flags[key] = args[index + 1];
  }
  return flags;
}

function report(name, findings, stdout, stderr) {
  if (findings.length === 0) stdout(`${name}: ok`);
  for (const finding of findings) stderr(`${name}: ${finding}`);
}

async function treeCheck({ root, guardsDir, treeGuards, env, reportPath, stdout, stderr }) {
  const onDisk = guardNames(guardsDir);
  const unlisted = onDisk.filter((name) => !treeGuards.includes(name) && !OUT_OF_TREE_CHECK.includes(name));
  let failed = 0;
  for (const name of treeGuards) {
    const findings = onDisk.includes(name)
      ? await runGuard({ guardsDir, name, root, env })
      : [`the guard file ${name}.mjs is missing`];
    report(name, findings, stdout, stderr);
    if (findings.length > 0) failed += 1;
  }
  for (const name of unlisted) {
    report(name, [`${name}.mjs is not in the list of tree guards in cli.mjs: list it or delete it`], stdout, stderr);
    failed += 1;
  }
  if (reportPath) writeFileSync(reportPath, `${JSON.stringify({ total: treeGuards.length + unlisted.length, failed, skipped: 0 })}\n`);
  return failed === 0 ? 0 : 1;
}

async function oneGuard({ root, guardsDir, args, env, stdout, stderr }) {
  const [name, ...rest] = args;
  const flags = parseFlags(rest);
  if (!name || flags === null || !guardNames(guardsDir).includes(name)) {
    stderr(USAGE);
    return 64;
  }
  const findings = await runGuard({ guardsDir, name, root, flags, env });
  report(name, findings, stdout, stderr);
  return findings.length === 0 ? 0 : 1;
}

export async function run(args, {
  root = process.cwd(), guardsDir = DEFAULT_GUARDS_DIR, treeGuards = TREE_GUARDS, env = process.env,
  reportPath = env.GATE_REPORT, stdout = console.log, stderr = console.error,
} = {}) {
  const [command, ...rest] = args;
  if (command === "check") return treeCheck({ root, guardsDir, treeGuards, env, reportPath, stdout, stderr });
  if (command === "guard") return oneGuard({ root, guardsDir, args: rest, env, stdout, stderr });
  if (command === "archive") return runArchive(rest, { root, env, stdout, stderr });
  if (command === "base") return runBase(rest, { root, stdout, stderr });
  stderr(USAGE);
  return 64;
}

await runMain(import.meta.url, (argv) => run(argv));
