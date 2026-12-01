import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { claudeFile, codexFile, codexPolicyFile, ompFile, resolveSurface } from "../../surfaces/lib/render.mjs";
import { CLIENTS, SURFACES, genericEntry } from "../../surfaces/lib/surface-table.mjs";

const PLUGIN = "plugins/calmer";
const ROOT = fileURLToPath(new URL("../../..", import.meta.url));

export const SCRIPT_COMMANDS = `${PLUGIN}/skills/calmer/scripts/commands`;
export const OMP_FILE = `${PLUGIN}/commands/omp.json`;
export const claudePath = (name) => `${PLUGIN}/commands/${name}.md`;
export const codexPath = (name) => `${PLUGIN}/skills/calmer-${name}/SKILL.md`;
export const codexPolicyPath = (name) => `${PLUGIN}/skills/calmer-${name}/agents/openai.yaml`;

export const declaresAllClients = (surfaces) => Array.isArray(surfaces) && CLIENTS.every((client) => surfaces.includes(client));

export async function commandMetas(root) {
  const dir = join(root, SCRIPT_COMMANDS);
  if (!existsSync(dir)) return new Map();
  const names = readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith(".mjs")).map((entry) => entry.name.slice(0, -".mjs".length)).sort();
  const metas = new Map();
  for (const name of names) metas.set(name, (await import(pathToFileURL(join(dir, `${name}.mjs`)).href)).meta ?? {});
  return metas;
}

export async function surfacesOf(root) {
  const metas = await commandMetas(root);
  const declared = SURFACES.map((entry) => resolveSurface(entry, metas.get(entry.name) ?? {}));
  const known = new Set(SURFACES.map((entry) => entry.name));
  const added = [...metas].filter(([name, meta]) => !known.has(name) && declaresAllClients(meta.surfaces));
  return [...declared, ...added.map(([name, meta]) => resolveSurface(genericEntry(name, meta), meta))];
}

export async function generate(root) {
  const surfaces = await surfacesOf(root);
  const files = new Map();
  for (const surface of surfaces) {
    files.set(claudePath(surface.name), claudeFile(surface));
    files.set(codexPath(surface.name), codexFile(surface));
    if (surface.explicit) files.set(codexPolicyPath(surface.name), codexPolicyFile());
  }
  files.set(OMP_FILE, ompFile(surfaces));
  return files;
}

export const outputs = [...(await generate(ROOT)).keys()].sort();
