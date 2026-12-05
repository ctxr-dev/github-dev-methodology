import { lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { isAbsolute, join, sep } from "node:path";

const GLOB = /[*?[\]]/;
const ENV_NAME = /^\.env(?:\.|$)/;
export const COPY_KIND = "worktree-copy";

export function parseWorktreeInclude(text) {
  const entries = [];
  const skipped = [];
  for (const raw of String(text).split("\n")) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    if (line.startsWith("!") || GLOB.test(line)) skipped.push(line);
    else entries.push(line.replace(/^\.\//, "").replace(/\/+$/, ""));
  }
  return { entries, skipped };
}

export function checkEntry(entry) {
  const text = String(entry);
  if (text === "" || /\0/.test(text)) return "the entry is empty or holds a NUL";
  if (isAbsolute(text)) return `${text} is absolute and must stay inside the repository`;
  if (text.split(/[\\/]/).includes("..")) return `${text} leaves the repository with ".."`;
  if (GLOB.test(text)) return `${text} is a pattern and only plain paths are copied`;
  return null;
}

function walk(root, relative, found) {
  for (const item of readdirSync(join(root, relative), { withFileTypes: true })) {
    if (item.name === ".git") continue;
    const next = join(relative, item.name);
    if (item.isSymbolicLink()) found.skipped.push({ entry: next, reason: "a symlink is never copied" });
    else if (item.isDirectory()) walk(root, next, found);
    else if (ENV_NAME.test(item.name)) found.skipped.push({ entry: next, reason: ".env is copied only when it is listed by name" });
    else found.files.push(next);
  }
}

export function planCopies({ sourceRoot, entries }) {
  const plan = { files: [], refused: [] };
  const base = realpathSync(sourceRoot);
  for (const entry of [...new Set(entries)]) {
    const problem = checkEntry(entry);
    if (problem !== null) {
      plan.refused.push({ entry, reason: problem });
      continue;
    }
    const full = join(base, entry);
    let stat;
    try {
      stat = lstatSync(full);
      if (!realpathSync(full).startsWith(base + sep)) throw new Error("outside");
    } catch {
      plan.refused.push({ entry, reason: "it is missing or leaves the repository" });
      continue;
    }
    if (stat.isSymbolicLink()) plan.refused.push({ entry, reason: "a symlink is never copied" });
    else if (stat.isDirectory()) {
      const found = { files: [], skipped: [] };
      walk(base, entry, found);
      plan.files.push(...found.files);
      plan.refused.push(...found.skipped);
    } else plan.files.push(entry);
  }
  plan.files = [...new Set(plan.files)];
  return plan;
}

export function readInclude(sourceRoot) {
  try {
    return parseWorktreeInclude(readFileSync(join(sourceRoot, ".worktreeinclude"), "utf8"));
  } catch {
    return { entries: [], skipped: [] };
  }
}

function refuseSymlinkedFolder(destRoot, file) {
  let probe = destRoot;
  for (const part of file.split(/[\\/]/u).slice(0, -1)) {
    probe = join(probe, part);
    let stat;
    try {
      stat = lstatSync(probe);
    } catch (error) {
      if (error.code === "ENOENT") return;
      throw error;
    }
    if (stat.isSymbolicLink()) throw new Error(`${probe} is a symlink, and a copy never writes through a symlink`);
  }
}

export function applyCopies({ atomic, sourceRoot, destRoot, plan }) {
  const copied = [];
  const kept = [];
  const refused = [...plan.refused];
  for (const file of plan.files) {
    try {
      refuseSymlinkedFolder(destRoot, file);
      const done = atomic.copyFileKind(COPY_KIND, join(sourceRoot, file), join(destRoot, file));
      (done.status === "copied" ? copied : kept).push(file);
    } catch (error) {
      refused.push({ entry: file, reason: error.message });
    }
  }
  return { copied, kept, refused };
}

export function copyIntoWorktree({ atomic, sourceRoot, destRoot, listed = [] }) {
  const include = readInclude(sourceRoot);
  const plan = planCopies({ sourceRoot, entries: [...listed, ...include.entries] });
  const result = applyCopies({ atomic, sourceRoot, destRoot, plan });
  return { ...result, unsupported: include.skipped };
}
