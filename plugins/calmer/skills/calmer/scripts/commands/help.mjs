import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { usageFailure } from "../core/worktrees/command.mjs";

const COMMANDS_DIR = dirname(fileURLToPath(import.meta.url));

const USAGE = "calmer help [--all]";

export const meta = { description: "list the everyday commands, or every command with --all", surfaces: "none", needs: [], usage: USAGE, canary: { args: [] } };

export const EVERYDAY = Object.freeze([
  "init", "status", "work", "release", "adopt", "cleanup", "plan sync", "pr check", "pr request-reviews", "pr watch", "pr round", "pr read",
  "merge", "config set", "doctor", "drift", "contribute", "validate",
]);

export const MAINTENANCE = Object.freeze([
  "worktrees add", "worktrees list", "worktrees repair", "config explain", "config move", "config guard off", "config guard on", "doctor --all",
  "iterations extend", "stack status", "secrets allow", "secrets off", "secrets scan", "validate release",
]);

const metaWords = (key) => new RegExp(`export const meta = \\{[^}]*?\\b${key}:\\s*"((?:[^"\\\\]|\\\\.)*)"`);
const DESCRIPTION = metaWords("description");
const SUMMARY = metaWords("summary");

function summaryOf(file) {
  const text = readFileSync(file, "utf8");
  const found = DESCRIPTION.exec(text) ?? SUMMARY.exec(text);
  return found === null ? "" : JSON.parse(`"${found[1]}"`);
}

function fileOf(commandsDir, form) {
  const words = form.split(" ").filter((word) => !word.startsWith("-"));
  for (let used = words.length; used >= 1; used -= 1) {
    const file = join(commandsDir, `${words.slice(0, used).join("-")}.mjs`);
    if (existsSync(file)) return file;
  }
  return null;
}

async function rowsOf(forms, commandsDir) {
  const rows = [];
  for (const form of forms) {
    const file = fileOf(commandsDir, form);
    if (file !== null) rows.push(`  calmer ${form}: ${summaryOf(file)}`);
  }
  return rows;
}

export async function helpLines({ commandsDir = COMMANDS_DIR, all = false } = {}) {
  const lines = ["Everyday commands:", ...(await rowsOf(EVERYDAY, commandsDir))];
  if (!all) return [...lines, "Maintenance commands are listed by: calmer help --all"];
  return [...lines, "", "Maintenance commands:", ...(await rowsOf(MAINTENANCE, commandsDir))];
}

export async function run(args) {
  const all = args.length === 1 && args[0] === "--all";
  if (args.length > 0 && !all) return usageFailure(`usage: ${USAGE}`);
  return { lines: await helpLines({ all }), data: { all } };
}
