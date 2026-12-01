import { existsSync } from "node:fs";
import { join } from "node:path";
import { readJson } from "./files.mjs";

export const PLUGIN_DIR = "plugins/calmer";
export const CLAUDE_CATALOG = ".claude-plugin/marketplace.json";
export const CODEX_CATALOG = ".agents/plugins/marketplace.json";
export const NAME = "calmer";
export const REPO_URL = "https://github.com/ctxr-dev/calmer.git";

const VERSION_FILES = ["package.json", `${PLUGIN_DIR}/package.json`, `${PLUGIN_DIR}/.claude-plugin/plugin.json`, `${PLUGIN_DIR}/.codex-plugin/plugin.json`];
const PLAIN_VERSION = /^\d+\.\d+\.\d+$/;

export const packageVersion = (root) => readJson(root, "package.json").value?.version;

export function versionProblems(root) {
  const reads = VERSION_FILES.map((path) => ({ path, ...readJson(root, path) }));
  const found = reads.filter(({ problem }) => problem !== undefined).map(({ problem }) => problem);
  const wanted = reads[0].value?.version;
  if (wanted === undefined) return found.length > 0 ? found : ["package.json has no version"];
  if (!PLAIN_VERSION.test(wanted)) found.push(`package.json version ${wanted} is not a plain x.y.z version`);
  for (const { path, value } of reads.slice(1)) {
    if (value !== undefined && value.version !== wanted) found.push(`${path} version ${value.version} differs from the package.json version ${wanted}`);
  }
  return found;
}

const onlyEntry = (catalog) => (Array.isArray(catalog?.plugins) && catalog.plugins.length === 1 ? catalog.plugins[0] : undefined);

function shapeProblems(path, catalog) {
  const found = [];
  if (catalog?.name !== NAME) found.push(`${path} must name the marketplace ${NAME}`);
  const entry = onlyEntry(catalog);
  if (entry === undefined) return [...found, `${path} must list exactly one plugin`];
  if (entry.name !== NAME) found.push(`${path} must list the plugin ${NAME}`);
  if (Object.hasOwn(entry, "version")) found.push(`${path} must not carry a version on the plugin entry: the plugin manifest holds it`);
  return found;
}

function claudeSourceProblems(source, version) {
  const wanted = { source: "git-subdir", url: REPO_URL, path: PLUGIN_DIR, ref: `v${version}` };
  return Object.entries(wanted).filter(([key, value]) => source?.[key] !== value).map(([key, value]) => `${CLAUDE_CATALOG} source.${key} must be ${value}`);
}

function codexSourceProblems(root, source) {
  const found = [];
  if (source?.source !== "local") found.push(`${CODEX_CATALOG} source.source must be local`);
  if (source?.path !== `./${PLUGIN_DIR}`) found.push(`${CODEX_CATALOG} source.path must be ./${PLUGIN_DIR}`);
  const target = String(source?.path ?? "").replace(/^\.\//, "");
  if (!existsSync(join(root, target, ".codex-plugin", "plugin.json"))) found.push(`${CODEX_CATALOG} points at ${target}, which has no .codex-plugin/plugin.json`);
  return found;
}

export function catalogProblems(root) {
  const version = packageVersion(root);
  const claude = readJson(root, CLAUDE_CATALOG);
  const codex = readJson(root, CODEX_CATALOG);
  const found = [claude.problem, codex.problem].filter((problem) => problem !== undefined);
  if (claude.value !== undefined) {
    found.push(...shapeProblems(CLAUDE_CATALOG, claude.value));
    const entry = onlyEntry(claude.value);
    if (entry !== undefined) found.push(...claudeSourceProblems(entry.source, version));
  }
  if (codex.value !== undefined) {
    found.push(...shapeProblems(CODEX_CATALOG, codex.value));
    const entry = onlyEntry(codex.value);
    if (entry !== undefined) found.push(...codexSourceProblems(root, entry.source));
  }
  return found;
}
