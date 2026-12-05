import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FolderError } from "../../core/data.mjs";
import { loadSinks } from "../../core/fs-atomic.mjs";
import { DIRECTORY_KIND } from "../../core/request/directory.mjs";
import { STORE_KIND } from "../../core/request/store.mjs";

const SKILL = "plugins/calmer/skills/calmer";
const TRANSPORT = "providers/github/transport.mjs";
const SINK_KINDS = Object.freeze([DIRECTORY_KIND, STORE_KIND]);
const FORBIDDEN_IMPORT = /\b(?:from\s*|import\s*\(\s*|import\s+)["'][^"']*\/(?:providers|clients)\//;
const GITHUB_WORD = /github|graphql|\bgh\b/i;
const VERSION_CONSTANT = /export const API_VERSION = "([^"]+)"/;
const HEADER_CONSTANT = /export const VERSION_HEADER = "([^"]+)"/;

export function sourcesOf(root, folder = "") {
  const dir = join(root, SKILL, "scripts", folder);
  if (!existsSync(dir)) return [];
  const names = readdirSync(dir, { recursive: true }).filter((name) => name.endsWith(".mjs")).sort();
  return names.map((name) => [folder === "" ? name : `${folder}/${name}`, readFileSync(join(dir, name), "utf8")]);
}

export function genericProblems(files) {
  return files.flatMap(([path, source]) => [
    ...(FORBIDDEN_IMPORT.test(source) ? [`${path} imports a provider or a client`] : []),
    ...(GITHUB_WORD.test(source) ? [`${path} holds a GitHub word, so it is not generic`] : []),
  ]);
}

export function versionProblems(files) {
  const source = files.find(([path]) => path === TRANSPORT)?.[1] ?? "";
  const version = VERSION_CONSTANT.exec(source)?.[1];
  const header = HEADER_CONSTANT.exec(source)?.[1];
  if (version === undefined || header === undefined) return [`${TRANSPORT} must export API_VERSION and VERSION_HEADER as plain string constants`];
  const holders = files.filter(([, text]) => text.includes(version) || text.toLowerCase().includes(header.toLowerCase())).map(([path]) => path);
  return holders.length === 1 && holders[0] === TRANSPORT ? [] : [`the API version must be set only in ${TRANSPORT}, found in: ${holders.join(", ")}`];
}

async function sinkProblems(root) {
  try {
    const { kinds } = loadSinks(join(root, SKILL, "assets/sinks"));
    return SINK_KINDS.filter((kind) => kinds.get(kind)?.slice !== "request-layer").map((kind) => `assets/sinks/request-layer.json must map the file kind "${kind}"`);
  } catch (error) {
    if (error instanceof FolderError) return error.problems;
    throw error;
  }
}

export const checks = Object.freeze([
  { name: "request-layer core files are generic", run: async (root) => genericProblems(sourcesOf(root, "core/request")) },
  { name: "request-layer API version has one home", run: async (root) => versionProblems(sourcesOf(root)) },
  { name: "request-layer sink file maps its kind", run: sinkProblems },
]);
