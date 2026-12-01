import { cpSync, existsSync, lstatSync, readFileSync, readdirSync, readlinkSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";

export class SandboxCopyError extends Error {}

export const rewriteOnce = (pattern, line) => (text, account) => {
  const everywhere = new RegExp(pattern.source, "g");
  if ((text.match(everywhere) ?? []).length !== 1) return null;
  return text.replace(pattern, (_, head) => `${head}${line(account)}`);
};

export const NODE_LOOKUP_SITE = Object.freeze({
  file: "plugins/calmer/skills/calmer/scripts/core/paths.mjs",
  apply: rewriteOnce(/(export function accountFolder\(\) \{\n)  return userInfo\(\)\.homedir;\n/, (account) => `  return ${JSON.stringify(account)};\n`),
});

const shellQuoted = (text) => `'${text.replaceAll("'", "'\\''")}'`;

export const LAUNCHER_LOOKUP_SITE = Object.freeze({
  file: "plugins/calmer/skills/calmer/scripts/clients/launcher.sh",
  apply: rewriteOnce(/(\n)eval "account=~\$user"\n/, (account) => `account=${shellQuoted(account)}\n`),
});

export const DEFAULT_SITES = Object.freeze([NODE_LOOKUP_SITE, LAUNCHER_LOOKUP_SITE]);

function entryOf(path) {
  const stat = lstatSync(path);
  if (stat.isSymbolicLink()) return { type: "link", value: readlinkSync(path) };
  if (stat.isDirectory()) return { type: "dir" };
  return { type: "file", mode: stat.mode & 0o777, value: readFileSync(path) };
}

export function listEntries(root, prefix = "") {
  const found = new Map();
  for (const name of readdirSync(join(root, prefix)).sort()) {
    const path = prefix === "" ? name : `${prefix}/${name}`;
    const entry = entryOf(join(root, path));
    found.set(path, entry);
    if (entry.type === "dir") for (const [child, value] of listEntries(root, path)) found.set(child, value);
  }
  return found;
}

const sameValue = (a, b) => (Buffer.isBuffer(a) && Buffer.isBuffer(b) ? a.equals(b) : a === b);
const sameEntry = (a, b) => a !== undefined && b !== undefined && a.type === b.type && a.mode === b.mode && sameValue(a.value, b.value);

export function differingPaths(exportDir, copyDir) {
  const left = listEntries(exportDir);
  const right = listEntries(copyDir);
  return [...new Set([...left.keys(), ...right.keys()])].sort().filter((path) => !sameEntry(left.get(path), right.get(path)));
}

export function buildSandboxCopy({ exportDir, copyDir, account, sites = DEFAULT_SITES }) {
  if (!isAbsolute(account)) throw new SandboxCopyError(`the account folder must be an absolute path: ${account}`);
  if (existsSync(copyDir) && readdirSync(copyDir).length > 0) throw new SandboxCopyError(`the copy folder is not empty: ${copyDir}`);
  cpSync(exportDir, copyDir, { recursive: true, verbatimSymlinks: true });
  const changed = [];
  const absent = [];
  for (const site of sites) {
    const path = join(copyDir, site.file);
    if (!existsSync(path)) {
      absent.push(site.file);
      continue;
    }
    const text = readFileSync(path, "utf8");
    const next = site.apply(text, account);
    if (next === null || next === text) throw new SandboxCopyError(`${site.file}: the file does not hold exactly one lookup to replace, so the shipped file changed shape`);
    writeFileSync(path, next);
    changed.push(site.file);
  }
  return { dir: copyDir, changed, absent };
}

export function verifySandboxCopy({ exportDir, copyDir, account, sites = DEFAULT_SITES }) {
  const expected = new Map();
  for (const site of sites) {
    const path = join(exportDir, site.file);
    if (existsSync(path)) expected.set(site.file, site.apply(readFileSync(path, "utf8"), account));
  }
  const differing = differingPaths(exportDir, copyDir);
  const problems = [];
  for (const path of differing) {
    if (!expected.has(path)) problems.push(`${path}: differs from the export and is not a lookup site`);
    else if ((existsSync(join(copyDir, path)) ? readFileSync(join(copyDir, path), "utf8") : null) !== expected.get(path)) problems.push(`${path}: differs from the export in more than its lookup`);
  }
  for (const [path, text] of expected) {
    if (text === null) problems.push(`${path}: the export does not hold exactly one lookup to replace`);
    else if (!differing.includes(path)) problems.push(`${path}: the lookup was not replaced`);
  }
  if (problems.length > 0) throw new SandboxCopyError(problems.join("\n"));
  return [...expected.keys()];
}
