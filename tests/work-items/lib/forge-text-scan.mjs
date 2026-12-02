import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

const INTERPOLATION = /\$\{([^{}]*)\}/g;
const FORGE_FIELD = /(?:\?\.|\.)(?:title|body)\s*(?:\?\?[^{}]*)?$/;
const FIELD_EXPRESSION = /[\w$]+(?:\??\.[\w$]+)*\??\.(?:title|body)/;
const FILL_SLOT = /\b(?:title|body)\s*:\s*([\w$]+(?:\??\.[\w$]+)*\??\.(?:title|body))\b/g;

export const SCANNED_FOLDERS = Object.freeze(["commands", "core"]);

function sourceFilesUnder(folder) {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return sourceFilesUnder(path);
    return entry.name.endsWith(".mjs") ? [path] : [];
  });
}

export function scriptSources(scriptsDir) {
  const sources = new Map();
  for (const folder of SCANNED_FOLDERS) {
    for (const path of sourceFilesUnder(join(scriptsDir, folder))) sources.set(relative(scriptsDir, path), readFileSync(path, "utf8"));
  }
  return sources;
}

function interpolations(line) {
  const found = [];
  for (const match of line.matchAll(INTERPOLATION)) {
    const expression = match[1].trim();
    if (FORGE_FIELD.test(expression)) found.push(FIELD_EXPRESSION.exec(expression)?.[0] ?? expression);
  }
  return found;
}

function fillSlots(line) {
  if (!line.includes("fill(")) return [];
  return [...line.matchAll(FILL_SLOT)].map((match) => match[1]);
}

export function forgeTextUses(sources) {
  const uses = [];
  for (const [file, source] of sources) {
    for (const [index, line] of source.split("\n").entries()) {
      for (const expression of [...interpolations(line), ...fillSlots(line)]) uses.push({ file, line: index + 1, expression });
    }
  }
  return uses;
}

const sameUse = (use) => (entry) => entry.file === use.file && entry.expression === use.expression;

export function unlistedUses(uses, allowed) {
  return uses.filter((use) => !allowed.some(sameUse(use)));
}

export function staleEntries(uses, allowed) {
  return allowed.filter((entry) => !uses.some((use) => sameUse(use)(entry)));
}

export const describeUse = (use) => `${use.file}:${use.line} prints ${use.expression} from GitHub outside an untrusted block`;
