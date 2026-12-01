import { compileCommand } from "./option-tables.mjs";
import { hasOption, optionsNamed, readOptions } from "./options.mjs";

const OPTION_SPEC = "global system local worktree file:f=required blob=required type:t=required default=required comment=required add replace-all get get-all get-regexp get-urlmatch unset unset-all rename-section remove-section list:l edit:e name-only show-origin show-scope includes no-includes null:z bool int bool-or-int path expiry-date fixed-value get-color get-colorbool literally no-type";

const CONFIG_TABLE = compileCommand(
  OPTION_SPEC.split(" ").map((entry) => {
    const [head, value = "none"] = entry.split("=");
    const [long, short = null] = head.split(":");
    return { long, short, value, negatable: false };
  }),
);

const SUBCOMMANDS = new Set(["set", "unset", "get", "list", "rename-section", "remove-section", "edit"]);

const LEGACY_ACTIONS = [
  ["rename-section", "rename-section"],
  ["remove-section", "remove-section"],
  ["unset", "unset"],
  ["unset-all", "unset"],
  ["edit", "edit"],
  ["list", "list"],
  ["get", "get"],
  ["get-all", "get"],
  ["get-regexp", "get"],
  ["get-urlmatch", "get"],
  ["get-color", "get"],
  ["get-colorbool", "get"],
  ["add", "set"],
  ["replace-all", "set"],
];

export function normalizeKey(key) {
  const first = key.indexOf(".");
  const last = key.lastIndexOf(".");
  if (first < 0) return key.toLowerCase();
  const section = key.slice(0, first).toLowerCase();
  const variable = key.slice(last + 1).toLowerCase();
  return last === first ? `${section}.${variable}` : `${section}.${key.slice(first + 1, last)}.${variable}`;
}

function legacyAction(read) {
  for (const [name, action] of LEGACY_ACTIONS) if (hasOption(read.options, name)) return action;
  return read.operands.length >= 2 ? "set" : "get";
}

function describe(form, action, operands) {
  const first = operands[0] ?? null;
  const touched = action === "rename-section" ? operands.slice(0, 2) : action === "remove-section" && first !== null ? [first] : [];
  const keyed = action === "set" || action === "unset" || action === "get";
  return {
    form,
    action,
    keyWord: keyed ? first : null,
    key: keyed && first !== null ? normalizeKey(first.value) : null,
    value: action === "set" ? operands[1] ?? null : null,
    sections: touched.map((word) => word.value.toLowerCase()),
    sectionWords: touched,
  };
}

export function readConfigForm(args) {
  const read = readOptions(args, CONFIG_TABLE, "git");
  const files = optionsNamed(read.options, "file");
  const first = read.operands[0]?.value;
  if (first !== undefined && SUBCOMMANDS.has(first) && !LEGACY_ACTIONS.some(([name]) => hasOption(read.options, name))) {
    return { ...describe("subcommand", first, read.operands.slice(1)), files };
  }
  return { ...describe("legacy", legacyAction(read), read.operands), files };
}
