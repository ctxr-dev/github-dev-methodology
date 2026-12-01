import { posix } from "node:path";
import { SCRIPTS } from "./files.mjs";

const STATIC_FROM = /(?:^|[\n;}])\s*(?:import|export)\b[^'";`]*?\bfrom\s*["']([^"']+)["']/g;
const SIDE_EFFECT = /(?:^|[\n;}])\s*import\s*["']([^"']+)["']/g;
const DYNAMIC_LITERAL = /\bimport\(\s*["'`]([^"'`]+)["'`]\s*\)/g;
const DYNAMIC_OTHER = /\bimport\(\s*(?!["'`])/g;

export const ZONES = Object.freeze(["core", "providers", "clients", "commands"]);
export const OPTIONAL_MODULES = Object.freeze([`${SCRIPTS}/core/secrets/index.mjs`]);

const FORBIDDEN = Object.freeze({
  core: ["providers", "clients", "commands"],
  providers: ["clients", "commands"],
  clients: ["providers", "commands"],
  commands: ["providers", "clients"],
});

export function specifiersOf(source) {
  const found = [];
  for (const pattern of [STATIC_FROM, SIDE_EFFECT, DYNAMIC_LITERAL]) for (const match of source.matchAll(pattern)) found.push(match[1]);
  return found;
}

export const hasComputedImport = (source) => DYNAMIC_OTHER.test(source);

export function zoneOf(path) {
  const inside = path.startsWith(`${SCRIPTS}/`) ? path.slice(SCRIPTS.length + 1) : null;
  if (inside === null) return null;
  const first = inside.split("/")[0];
  return ZONES.includes(first) ? first : "top";
}

export function importViolations(files) {
  const problems = [];
  for (const [path, source] of files) {
    const from = zoneOf(path);
    if (from === null) continue;
    for (const specifier of specifiersOf(source)) {
      if (specifier.startsWith("node:")) continue;
      if (!specifier.startsWith(".")) {
        problems.push(`${path} imports the package "${specifier}": the plugin has no dependencies`);
        continue;
      }
      const target = posix.join(posix.dirname(path), specifier);
      const to = zoneOf(target);
      if (to === null) problems.push(`${path} imports ${specifier}, which leaves the scripts folder`);
      else if ((FORBIDDEN[from] ?? []).includes(to)) problems.push(`${path} (${from}) imports ${specifier} (${to})`);
      else if (!files.has(target) && !OPTIONAL_MODULES.includes(target)) problems.push(`${path} imports ${specifier}, which does not exist`);
    }
  }
  return problems.sort();
}
