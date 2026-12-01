import { existsSync, readdirSync } from "node:fs";

function commandFileForms(commandsDir) {
  if (!existsSync(commandsDir)) return [];
  return readdirSync(commandsDir).filter((name) => name.endsWith(".mjs")).map((name) => name.slice(0, -".mjs".length).replaceAll("-", " "));
}

export function productForms({ commandsDir, everyday, maintenance, extra = [] }) {
  return [...new Set([...everyday, ...maintenance, ...extra, ...commandFileForms(commandsDir)])];
}
