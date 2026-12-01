import { parseArgv } from "./argv-forms.mjs";

const CONFIG_READS = ["get", "get-all", "get-regexp", "get-urlmatch", "get-color", "get-colorbool", "list", "l", "edit", "e"];
const CONFIG_LEGACY_WRITES = ["add", "unset", "unset-all", "replace-all", "remove-section"];
const CONFIG_SUBCOMMANDS = ["set", "unset", "rename-section", "remove-section", "get", "list", "edit"];
const NAMESPACE_MATCHERS = ["first-operand-under-namespace", "refspec-destination-under-namespace"];

const isRemoteKey = (name) => name.toLowerCase().startsWith("remote.");

function destinationOf(refspec) {
  const body = refspec.startsWith("+") ? refspec.slice(1) : refspec;
  const colon = body.lastIndexOf(":");
  return colon < 0 ? null : body.slice(colon + 1);
}

function configTargets(parsed) {
  const names = parsed.options.map((option) => option.name);
  const { operands } = parsed;
  if (names.some((name) => CONFIG_READS.includes(name))) return [];
  if (names.includes("rename-section")) return operands.slice(0, 2);
  if (names.some((name) => CONFIG_LEGACY_WRITES.includes(name))) return operands.slice(0, 1);
  const [first, ...rest] = operands;
  if (first === "rename-section") return rest.slice(0, 2);
  if (["set", "unset", "remove-section"].includes(first)) return rest.slice(0, 1);
  if (CONFIG_SUBCOMMANDS.includes(first)) return [];
  return operands.length >= 2 ? operands.slice(0, 1) : [];
}

const MATCHERS = {
  "first-operand-under-namespace": (parsed, form, namespace) => parsed.operands.length > 0 && parsed.operands[0].startsWith(namespace),
  "refspec-destination-under-namespace": (parsed, form, namespace) => parsed.operands.slice(1).some((spec) => destinationOf(spec)?.startsWith(namespace) === true),
  "config-write-to-remote-section": (parsed) => configTargets(parsed).some(isRemoteKey),
  "subcommand-in-list": (parsed, form) => form.subcommands.includes(parsed.operands[0]),
};

export const MATCHER_NAMES = Object.freeze(Object.keys(MATCHERS));

export function matchRemoteRefForm(words, data) {
  const [program, verb, ...rest] = words;
  if (program !== "git") return null;
  for (const form of data.forms) {
    if (form.verb !== verb || MATCHERS[form.match] === undefined) continue;
    const parsed = parseArgv(rest, { valueOptions: form.valueOptions ?? [] });
    if (MATCHERS[form.match](parsed, form, data.namespace)) return form.id;
  }
  return null;
}

export function matchRemoteRefPath(path, data, dirs) {
  for (const dir of dirs) {
    const prefix = dir.endsWith("/") ? dir : dir + "/";
    if (!path.startsWith(prefix)) continue;
    const relative = path.slice(prefix.length);
    const hit = data.files.patterns.find((pattern) => (pattern.endsWith("/**") ? relative.startsWith(pattern.slice(0, -2)) : relative === pattern));
    if (hit !== undefined) return hit;
  }
  return null;
}

export function derivedNearMisses(data) {
  const found = [];
  for (const form of data.forms.filter((entry) => NAMESPACE_MATCHERS.includes(entry.match))) {
    for (const words of form.positives) {
      const swapped = words.map((word) => word.split(data.namespace).join("refs/heads/"));
      if (swapped.some((word, index) => word !== words[index])) found.push(swapped);
    }
  }
  return found;
}

export const remoteRefNearMisses = (data) => [...data.forms.flatMap((form) => form.nearMisses), ...derivedNearMisses(data)];
