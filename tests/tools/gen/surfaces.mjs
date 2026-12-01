import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { claudeFile, codexFile, ompFile, resolveSurface } from "../../surfaces/lib/render.mjs";
import { SURFACES, USER_COMMANDS } from "../../surfaces/lib/surface-table.mjs";

const PLUGIN = "plugins/calmer";
export const SCRIPT_COMMANDS = `${PLUGIN}/skills/calmer/scripts/commands`;
export const OMP_FILE = `${PLUGIN}/commands/omp.json`;
export const claudePath = (name) => `${PLUGIN}/commands/${name}.md`;
export const codexPath = (name) => `${PLUGIN}/skills/calmer-${name}/SKILL.md`;

export const outputs = [...USER_COMMANDS.flatMap((name) => [claudePath(name), codexPath(name)]), OMP_FILE];

export async function metaOf(root, name) {
  const file = join(root, SCRIPT_COMMANDS, `${name}.mjs`);
  if (!existsSync(file)) return {};
  return (await import(pathToFileURL(file).href)).meta ?? {};
}

export async function surfacesOf(root) {
  return Promise.all(SURFACES.map(async (entry) => resolveSurface(entry, await metaOf(root, entry.name))));
}

export async function generate(root) {
  const surfaces = await surfacesOf(root);
  const files = new Map();
  for (const surface of surfaces) {
    files.set(claudePath(surface.name), claudeFile(surface));
    files.set(codexPath(surface.name), codexFile(surface));
  }
  files.set(OMP_FILE, ompFile(surfaces));
  return files;
}
