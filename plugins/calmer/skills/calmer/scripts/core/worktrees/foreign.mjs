import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { real } from "./repository.mjs";

export const FOREIGN_ROOTS_FILE = join(dirname(fileURLToPath(import.meta.url)), "../../../assets/foreign-roots.json");
const BASES = Object.freeze(["repo", "codex-home", "home"]);

export function loadForeignRoots(file = FOREIGN_ROOTS_FILE) {
  const value = JSON.parse(readFileSync(file, "utf8"));
  const problems = [];
  if (value.v !== 2 || !Array.isArray(value.roots)) problems.push("foreign-roots.json must be {v: 2, roots: [...]}");
  for (const [index, root] of (value.roots ?? []).entries()) {
    if (typeof root.owner !== "string" || !BASES.includes(root.base) || typeof root.path !== "string" || root.path.startsWith("/") || root.path.includes("..")) problems.push(`roots[${index}] needs owner, base (${BASES.join(", ")}) and a relative path`);
  }
  if (problems.length > 0) throw new Error(`calmer: ${problems.join("; ")}`);
  return value.roots;
}

export function resolveRoots({ roots, repoRoot, accountHome, env = {} }) {
  const baseOf = { repo: repoRoot, "codex-home": env.CODEX_HOME ?? join(accountHome, ".codex"), home: accountHome };
  return roots.map((root) => ({ owner: root.owner, dir: join(baseOf[root.base], root.path) }));
}

export const nativeRoots = (kit) => resolveRoots({ roots: loadForeignRoots(), repoRoot: kit.repository.mainRoot, accountHome: kit.accountHome ?? homedir(), env: kit.env ?? {} });

export function dirSize(path, { limit = 200000 } = {}) {
  let total = 0;
  let seen = 0;
  const stack = [path];
  while (stack.length > 0 && seen < limit) {
    const current = stack.pop();
    let stat;
    try {
      stat = lstatSync(current);
    } catch {
      continue;
    }
    seen += 1;
    total += stat.size;
    if (!stat.isDirectory()) continue;
    try {
      for (const name of readdirSync(current)) stack.push(join(current, name));
    } catch {
      continue;
    }
  }
  return total;
}

const underRoot = (path, roots) => roots.find((root) => real(path) === real(root.dir) || real(path).startsWith(`${real(root.dir)}/`)) ?? null;

export const nativeOwnerOf = (kit, path) => underRoot(path, nativeRoots(kit))?.owner ?? null;

export function foreignTable({ registered, leasedPaths, mainRoot, roots, sizeOf = dirSize }) {
  const leased = new Set([...leasedPaths].map(real));
  const known = new Set(registered.map((item) => real(item.path)));
  const rows = registered
    .filter((item) => real(item.path) !== real(mainRoot) && !leased.has(real(item.path)) && !item.bare)
    .map((item) => ({ path: item.path, branch: item.branch, owner: underRoot(item.path, roots)?.owner ?? "other", registered: true, size: sizeOf(item.path) }));
  for (const root of roots) {
    let names = [];
    try {
      names = readdirSync(root.dir, { withFileTypes: true }).filter((item) => item.isDirectory()).map((item) => join(root.dir, item.name));
    } catch {
      continue;
    }
    for (const path of names) {
      const inside = [...known].some((item) => item === real(path) || item.startsWith(`${real(path)}/`));
      if (!inside) rows.push({ path, branch: null, owner: root.owner, registered: false, size: sizeOf(path) });
    }
  }
  return rows;
}
