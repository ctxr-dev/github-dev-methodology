import { homedir } from "node:os";
import { isAbsolute, join, resolve, sep } from "node:path";
import { isFileTool } from "./file-tools.mjs";
import { joinComponents, splitComponents } from "./path-glob.mjs";
import { expandHome } from "./protected-roots.mjs";
import { denyReason } from "./reason-text.mjs";
import { createPhysical, nativeRealpath } from "./resolve-path.mjs";

const spellings = (absolute, physical) => [resolve(absolute), joinComponents(physical(splitComponents(absolute)))].map((path) => path.toLowerCase());

function protectedFiles(context, account, physical) {
  const files = [join(account, ".calmer.configured")];
  if (typeof context.calmerHome === "string" && context.calmerHome !== "") files.push(join(context.calmerHome, "state", "switch.json"));
  return files.flatMap((file) => spellings(file, physical));
}

function targetOf(path, context, account) {
  const expanded = expandHome(path, account);
  if (isAbsolute(expanded)) return expanded;
  const base = typeof context.cwd === "string" && isAbsolute(context.cwd) ? context.cwd : account;
  return `${base}${sep}${expanded}`;
}

export function writesProtectedFile(unit, context) {
  if (!isFileTool(unit?.tool)) return false;
  if (typeof unit.path !== "string" || unit.path === "") return false;
  const account = typeof context.account === "string" && context.account !== "" ? context.account : homedir();
  const physical = createPhysical(context.realpath ?? nativeRealpath);
  const protectedSpellings = protectedFiles(context, account, physical);
  return spellings(targetOf(unit.path, context, account), physical).some((spelling) => protectedSpellings.includes(spelling));
}

const RULE = "sentinel-file-tool";
const REASON = denyReason(RULE, "This edit", "it would change the file that tells Calmer where its settings are, or the switch that turns the guard off");

export const rows = [{ id: RULE, match: (unit, context) => (writesProtectedFile(unit, context) ? { decision: "deny", rule: RULE, reason: REASON, mapped: true } : null) }];
