import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, parse, resolve, sep } from "node:path";
import { denyReason } from "./reason-text.mjs";

const FILE_TOOLS = new Set(["edit", "write", "multiedit", "notebookedit", "apply_patch"]);

function physicalPath(absolute, realpath) {
  const { root } = parse(absolute);
  let current = root;
  for (const part of absolute.slice(root.length).split(sep)) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      current = dirname(current);
      continue;
    }
    const next = join(current, part);
    try {
      current = realpath(next) ?? next;
    } catch {
      current = next;
    }
  }
  return current;
}

function expandHome(path, account) {
  if (path === "~") return account;
  return path.startsWith("~/") ? join(account, path.slice(2)) : path;
}

const spellings = (absolute, realpath) => [resolve(absolute), physicalPath(absolute, realpath)].map((path) => path.toLowerCase());

function protectedFiles(context, account, realpath) {
  const files = [join(account, ".calmer.configured")];
  if (typeof context.calmerHome === "string" && context.calmerHome !== "") files.push(join(context.calmerHome, "state", "switch.json"));
  return files.flatMap((file) => spellings(file, realpath));
}

function targetOf(path, context, account) {
  const expanded = expandHome(path, account);
  if (isAbsolute(expanded)) return expanded;
  const base = typeof context.cwd === "string" && isAbsolute(context.cwd) ? context.cwd : account;
  return `${base}${sep}${expanded}`;
}

export function writesProtectedFile(unit, context) {
  if (typeof unit?.tool !== "string" || !FILE_TOOLS.has(unit.tool.toLowerCase())) return false;
  if (typeof unit.path !== "string" || unit.path === "") return false;
  const account = typeof context.account === "string" && context.account !== "" ? context.account : homedir();
  const realpath = context.realpath ?? realpathSync.native;
  const protectedSpellings = protectedFiles(context, account, realpath);
  return spellings(targetOf(unit.path, context, account), realpath).some((spelling) => protectedSpellings.includes(spelling));
}

const RULE = "sentinel-file-tool";
const REASON = denyReason(RULE, "This edit", "it would change the file that tells Calmer where its settings are, or the switch that turns the guard off");

export const rows = [{ id: RULE, match: (unit, context) => (writesProtectedFile(unit, context) ? { decision: "deny", rule: RULE, reason: REASON, mapped: true } : null) }];
