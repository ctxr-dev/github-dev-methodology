import { accessSync, constants, existsSync, realpathSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { collectGitConfigFiles, writeGitConfigRecord } from "../authority/git-config-record.mjs";
import { cleanPath, createExec } from "../exec.mjs";
import { ON_DISK_VERSION } from "../fs-atomic.mjs";
import { nodePathFile, toolPathsFile } from "../paths.mjs";

export const PS_CANDIDATES = Object.freeze(["/bin/ps", "/usr/bin/ps"]);
export const MISSING_RECORD_LINE = "Calmer has not recorded node, git, gh and ps yet, and it does not do that from inside an agent: run `calmer doctor` in your own terminal once.";
export const NO_PS_LINE = "Calmer needs the ps program, and this machine has none, so Calmer cannot tell whether an agent started a command. Install it (on Debian and Ubuntu the package is procps) and run calmer doctor again.";
const FOUND_ON_PATH = Object.freeze(["git", "gh"]);

export function isRunnable(path) {
  try {
    accessSync(path, constants.X_OK);
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

export function findOnPath(name, pathValue, roots = [tmpdir()]) {
  for (const folder of cleanPath(pathValue, { roots }).split(delimiter)) {
    if (folder !== "" && isRunnable(join(folder, name))) return realpathSync(join(folder, name));
  }
  return null;
}

export function firstRecordPs({ candidates = PS_CANDIDATES, pathValue = "", roots } = {}) {
  const fixed = candidates.find(isRunnable);
  if (fixed !== undefined) return { path: realpathSync(fixed), fromPath: false };
  const found = findOnPath("ps", pathValue, roots);
  return found === null ? null : { path: found, fromPath: true };
}

export const probeAncestor = ({ home, env, psPath }) => createExec({ home, env, read: () => JSON.stringify({ ps: psPath }) }).clientAncestor();

function currentRecord(atomic, home) {
  const read = atomic.readKind("tool-paths", toolPathsFile(home));
  const record = read.status === "ok" ? { ...read.value } : {};
  delete record.v;
  return record;
}

function missingEntries(record, env, roots) {
  const found = {};
  for (const tool of FOUND_ON_PATH) {
    const path = record[tool] === undefined ? findOnPath(tool, env.PATH ?? "", roots) : null;
    if (path !== null) found[tool] = path;
  }
  return found;
}

export async function recordTools({ home, env = process.env, atomic, candidates, roots, execPath = process.execPath, probe = probeAncestor }) {
  const record = currentRecord(atomic, home);
  const nodeMissing = atomic.readKind("node-path", nodePathFile(home)).status === "missing";
  const found = missingEntries(record, env, roots);
  const first = record.ps === undefined ? firstRecordPs({ candidates, pathValue: env.PATH ?? "", roots }) : null;
  if (first !== null) found.ps = first.path;
  if (Object.keys(found).length === 0 && !nodeMissing) return { status: "kept", wrote: [], psFromPath: false, lines: [] };
  const psPath = record.ps ?? first?.path ?? null;
  if (psPath === null) return { status: "no-ps", wrote: [], psFromPath: false, lines: [NO_PS_LINE] };
  if (probe({ home, env, psPath }) !== null) return { status: "under-client", wrote: [], psFromPath: false, lines: [MISSING_RECORD_LINE] };
  const wrote = [];
  if (Object.keys(found).length > 0) {
    await atomic.writeKind("tool-paths", toolPathsFile(home), { v: ON_DISK_VERSION, ...record, ...found });
    wrote.push(...Object.keys(found));
  }
  if (nodeMissing) {
    await atomic.writeKind("node-path", nodePathFile(home), `${realpathSync(execPath)}\n`);
    wrote.push("node");
  }
  return { status: "written", wrote, psFromPath: first?.fromPath === true, lines: [] };
}

export async function recordGitConfig({ atomic, home, account, cwd, exec, exists = existsSync }) {
  try {
    const git = (args, where) => exec.run("git", args, { cwd: where });
    const query = { git, cwd, account, exists };
    if (collectGitConfigFiles(query).length > 0) await writeGitConfigRecord({ atomic, home, ...query });
  } catch {
    return;
  }
}
