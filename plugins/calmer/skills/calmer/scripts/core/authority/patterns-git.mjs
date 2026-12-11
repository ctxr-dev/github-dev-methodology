import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GUARD_DIR } from "./guard-store.mjs";

const FILE = join(GUARD_DIR, "git-patterns.json");

let loaded = null;
export const gitPatterns = () => (loaded ??= JSON.parse(readFileSync(FILE, "utf8")));

const named = (option, name) => option.names.includes(name) || option.base === name;
export const optionPresent = (command, name) => command.options.some((option) => named(option, name));

function holds(condition, command) {
  if (condition.optionAny !== undefined) return condition.optionAny.some((name) => optionPresent(command, name));
  if (condition.argAny !== undefined) return condition.argAny.some((word) => command.args.some((arg) => arg.value === word));
  if (condition.apply === true) return command.apply !== null;
  return false;
}

const startsWith = (words, prefix) => prefix.every((word, index) => words?.[index] === word);

function toolMatches(form, command) {
  if (form.tool !== command.tool) return false;
  if (command.tool === "git") return form.verbs.includes(command.verb);
  if (command.tool === "calmer") return startsWith(command.path, form.path);
  return false;
}

export function matchForm(form, command) {
  if (!toolMatches(form, command)) return false;
  if ((form.when ?? []).some((condition) => !holds(condition, command))) return false;
  return !(form.unless ?? []).some((condition) => holds(condition, command));
}

export function matchNpmForm(form, segment, markers = []) {
  if (form.tool !== "npm" || segment.program?.name !== "npm" || !markers.includes(form.marker)) return false;
  const words = segment.words.slice(1).map((word) => word.value);
  return form.sequences.some((sequence) => startsWith(words, sequence));
}

export const commandFormsOf = (command, data = gitPatterns()) => data.forms.filter((form) => form.tool !== "npm" && matchForm(form, command));

export const pushTransport = (command, data = gitPatterns()) => commandFormsOf(command, data).some((form) => form.transport === true);

export const npmFormsOf = (segment, markers = [], data = gitPatterns()) => data.forms.filter((form) => matchNpmForm(form, segment, markers));

export function askPathOf(command, data = gitPatterns()) {
  if (command.tool !== "gh") return null;
  return data.asks.find((ask) => ask.paths.includes(command.canonical)) ?? null;
}

export function checkGitPatterns(data = gitPatterns()) {
  const problems = [];
  const seen = new Set();
  for (const row of [...data.forms, ...data.asks]) {
    if (seen.has(row.id)) problems.push(`${row.id} is listed twice`);
    seen.add(row.id);
    if (!Array.isArray(row.pairs) || row.pairs.length === 0) problems.push(`${row.id} carries no verb-and-subcommand pair`);
    if (!Array.isArray(row.positives) || row.positives.length === 0) problems.push(`${row.id} has no positive`);
    if (!Array.isArray(row.nearMisses) || row.nearMisses.length === 0) problems.push(`${row.id} has no near miss`);
  }
  return problems;
}
