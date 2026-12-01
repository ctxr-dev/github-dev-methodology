import { existsSync } from "node:fs";
import { join } from "node:path";
import { readJson, readText } from "./files.mjs";
import { PLUGIN_DIR } from "./versions.mjs";

const HOOK_FILES = ["hooks/hooks.json", "hooks/codex-hooks.json"];
const PLUGIN_ROOT_PATH = /\$\{?(?:CLAUDE_)?PLUGIN_ROOT\}?\/([\w./-]+)/g;
const CODEX_PATH_KEYS = ["skills", "hooks"];

const insidePlugin = (root, path) => existsSync(join(root, PLUGIN_DIR, path));
const withoutDot = (path) => path.replace(/^\.\//, "");

function hookProblems(root, file) {
  const path = `${PLUGIN_DIR}/${file}`;
  const text = readText(root, path);
  if (text === null) return [`${path} is missing`];
  const named = [...new Set([...text.matchAll(PLUGIN_ROOT_PATH)].map((match) => match[1]))];
  if (named.length === 0) return [`${path} has no command that runs a file of the plugin`];
  return named.filter((target) => !insidePlugin(root, target)).map((target) => `${path} runs ${target}, which does not exist in ${PLUGIN_DIR}`);
}

function codexProblems(root) {
  const path = `${PLUGIN_DIR}/.codex-plugin/plugin.json`;
  const { value } = readJson(root, path);
  if (value === undefined) return [];
  return CODEX_PATH_KEYS.flatMap((key) => {
    if (typeof value[key] !== "string") return [`${path} has no ${key} path`];
    return insidePlugin(root, withoutDot(value[key])) ? [] : [`${path} ${key} names ${value[key]}, which does not exist in ${PLUGIN_DIR}`];
  });
}

function extensionProblems(root) {
  const path = `${PLUGIN_DIR}/package.json`;
  const { value } = readJson(root, path);
  if (value === undefined) return [];
  const extensions = value.omp?.extensions;
  if (!Array.isArray(extensions) || extensions.length === 0) return [`${path} lists no OMP extension in omp.extensions`];
  return extensions.filter((file) => !insidePlugin(root, withoutDot(file))).map((file) => `${path} omp.extensions names ${file}, which does not exist in ${PLUGIN_DIR}`);
}

export const pathProblems = (root) => [...HOOK_FILES.flatMap((file) => hookProblems(root, file)), ...codexProblems(root), ...extensionProblems(root)];
