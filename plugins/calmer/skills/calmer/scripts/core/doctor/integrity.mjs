import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fail, ok } from "./lines.mjs";

export const LIST_NAME = "integrity.json";
export const LIST_VERSION = 2;
const REPO_NAME = "@ctxr/calmer";
const changed = (path) => `Plugin file changed or missing: ${path}. Install the plugin again. This check cannot tell who changed it.`;

function isDevelopmentCheckout(pluginRoot, read) {
  const packageDir = join(pluginRoot, "..", "..");
  try {
    return JSON.parse(read(join(packageDir, "package.json"), "utf8")).name === REPO_NAME && existsSync(join(packageDir, ".git"));
  } catch {
    return false;
  }
}

export function hashFiles(root, read = readFileSync) {
  const files = {};
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    const path = relative(root, join(entry.parentPath, entry.name)).split(sep).join("/");
    if (path === LIST_NAME || entry.isDirectory()) continue;
    files[path] = entry.isFile() ? createHash("sha256").update(read(join(root, path))).digest("hex") : "not a regular file";
  }
  return files;
}

export function differences(actual, listed) {
  const names = [...new Set([...Object.keys(actual), ...Object.keys(listed)])].sort();
  return names.filter((name) => actual[name] !== listed[name]);
}

export function integrityLines(ports) {
  const root = ports.pluginRoot;
  const read = ports.read;
  if (isDevelopmentCheckout(root, read)) return [ok("plugin-files", "Plugin files: not checked (development checkout)")];
  let listed;
  try {
    const parsed = JSON.parse(read(join(root, LIST_NAME), "utf8"));
    if (parsed?.v !== LIST_VERSION || typeof parsed.files !== "object" || parsed.files === null) throw new Error("not a version 2 list");
    listed = parsed.files;
  } catch {
    return [fail("plugin-files", changed(LIST_NAME))];
  }
  if (!existsSync(root)) return [fail("plugin-files", changed(root))];
  const wrong = differences(hashFiles(root, read), listed);
  if (wrong.length > 0) return [fail("plugin-files", changed(wrong[0]), wrong.map((path) => `differs: ${path}`))];
  return [ok("plugin-files", `Plugin files: all ${Object.keys(listed).length} match this release (a tripwire, not protection).`)];
}
