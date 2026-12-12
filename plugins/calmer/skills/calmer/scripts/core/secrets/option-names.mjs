import { shippedTables } from "../authority/option-tables.mjs";
import { resolveLong } from "../authority/options.mjs";

const WGET_FILE_OPTIONS = Object.freeze([
  { name: "post-file", shortest: "post-f" },
  { name: "body-file", shortest: "body-f" },
]);

export function gitLongOption(verb, name) {
  const found = resolveLong(shippedTables().git.verbs.get(verb) ?? null, name, "git");
  if (!found.known || found.ambiguous || found.option === null) return null;
  return found.names[0] === found.option.long ? found.option.long : null;
}

export function wgetFileOption(name) {
  const hit = WGET_FILE_OPTIONS.find((option) => option.name.startsWith(name) && name.length >= option.shortest.length);
  return hit === undefined ? null : hit.name;
}
