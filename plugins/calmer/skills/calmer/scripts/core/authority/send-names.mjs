import { shippedTables } from "./option-tables.mjs";
import { resolveLong } from "./options.mjs";

const EXPAND = "expand-";
const same = (name) => name;

function uniquePrefix(command) {
  if (command === undefined || command === null) return same;
  return (name) => {
    const found = resolveLong(command, name, "git");
    if (!found.known || found.ambiguous || found.option === null) return name;
    return found.names[0] === found.option.long ? found.option.long : name;
  };
}

function expanded(valueOptions) {
  const takesValue = new Set(valueOptions);
  return (name) => (name.startsWith(EXPAND) && takesValue.has(name.slice(EXPAND.length)) ? name.slice(EXPAND.length) : name);
}

export const LONG_NAME_RULES = Object.freeze(["curl", "git", "wget"]);

export function longNameResolver(form) {
  const rule = form.longNames ?? "exact";
  if (rule === "curl") return expanded(form.valueOptions ?? []);
  if (rule === "git") return uniquePrefix(shippedTables().git.verbs.get(form.verb));
  if (rule === "wget") return uniquePrefix(shippedTables().wget);
  return same;
}
