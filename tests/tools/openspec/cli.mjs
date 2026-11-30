import { readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { run as runArchive } from "./archive.mjs";
import { run as runBase } from "./guards/fingerprint.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_GUARDS_DIR = join(HERE, "guards");
const NOT_IN_TREE_CHECK = new Set(["prefix", "skills-exclusion"]);
const USAGE = "usage: cli.mjs check | guard <name> [--base <ref>] [--branch <name>] [--change <id>] | archive <change> | base <change>";

function guardNames(guardsDir) {
  return readdirSync(guardsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".mjs"))
    .map((entry) => entry.name.slice(0, -".mjs".length))
    .sort();
}

async function runGuard(guardsDir, name, options) {
  const module = await import(pathToFileURL(join(guardsDir, `${name}.mjs`)).href);
  if (typeof module.check !== "function") return [`${name}.mjs exports no check function`];
  return module.check(options);
}

function guardOptions(root, flags) {
  return {
    root,
    openspecBin: process.env.OPENSPEC_BIN ?? "openspec",
    skillsBin: process.env.SKILLS_BIN ?? "skills",
    ...flags,
  };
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

async function treeCheck({ root, guardsDir, reportPath, stdout, stderr }) {
  const names = guardNames(guardsDir).filter((name) => !NOT_IN_TREE_CHECK.has(name));
  if (names.length === 0) {
    stderr(`no guard found in ${guardsDir}`);
    return 1;
  }
  let failed = 0;
  for (const name of names) {
    const findings = await runGuard(guardsDir, name, guardOptions(root, {}));
    report(name, findings, stdout, stderr);
    if (findings.length > 0) failed += 1;
  }
  if (reportPath) writeFileSync(reportPath, `${JSON.stringify({ total: names.length, failed, skipped: 0 })}\n`);
  return failed === 0 ? 0 : 1;
}

async function oneGuard({ root, guardsDir, args, stdout, stderr }) {
  const [name, ...rest] = args;
  const flags = parseFlags(rest);
  if (!name || flags === null || !guardNames(guardsDir).includes(name)) {
    stderr(USAGE);
    return 64;
  }
  const findings = await runGuard(guardsDir, name, guardOptions(root, flags));
  report(name, findings, stdout, stderr);
  return findings.length === 0 ? 0 : 1;
}

export async function run(args, {
  root = process.cwd(), guardsDir = DEFAULT_GUARDS_DIR, reportPath = process.env.GATE_REPORT,
  stdout = console.log, stderr = console.error,
} = {}) {
  const [command, ...rest] = args;
  if (command === "check") return treeCheck({ root, guardsDir, reportPath, stdout, stderr });
  if (command === "guard") return oneGuard({ root, guardsDir, args: rest, stdout, stderr });
  if (command === "archive") return runArchive(rest, { root, stdout, stderr });
  if (command === "base") return runBase(rest, { root, stdout, stderr });
  stderr(USAGE);
  return 64;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await run(process.argv.slice(2));
}
