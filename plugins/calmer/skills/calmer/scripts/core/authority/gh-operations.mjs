import { endpointOf } from "./gh-endpoint.mjs";
import { optionPresent } from "./patterns-git.mjs";
import { ACTIONS } from "./lock-reasons.mjs";

const READ_METHODS = new Set(["GET", "HEAD"]);
const routeCache = new Map();

const valuesOf = (command, name) => command.options.filter((option) => option.names.includes(name)).map((option) => option.value).filter((value) => value !== null);
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function splitField(text) {
  const at = text.indexOf("=");
  return at < 0 ? { name: text, value: "" } : { name: text.slice(0, at), value: text.slice(at + 1) };
}

function skipString(text, from) {
  let at = from + 1;
  while (at < text.length && text[at] !== '"') at += text[at] === "\\" ? 2 : 1;
  return at;
}

function fieldsAtTop(text, from) {
  const names = [];
  let depth = 1;
  for (let at = from; at < text.length && depth > 0; at += 1) {
    const char = text[at];
    if (char === '"') at = skipString(text, at);
    else if (char === "{" || char === "(") depth += 1;
    else if (char === "}" || char === ")") depth -= 1;
    else if (depth === 1 && /[A-Za-z_]/.test(char)) {
      const word = /^[A-Za-z_][A-Za-z0-9_]*/.exec(text.slice(at))[0];
      const after = text.slice(at + word.length).match(/^\s*:\s*([A-Za-z_][A-Za-z0-9_]*)/);
      names.push(after === null ? word : after[1]);
      at += after === null ? word.length - 1 : after[0].length + word.length - 1;
    }
  }
  return names;
}

export function mutationNames(text) {
  const names = [];
  for (const start of text.matchAll(/\bmutation\b/g)) {
    const open = text.indexOf("{", start.index);
    if (open >= 0) names.push(...fieldsAtTop(text, open + 1));
  }
  return names;
}

function readGraphql(command, fields, hasInput) {
  const query = fields.find((field) => field.name === "query");
  const carrier = command.options.find((option) => option.value?.startsWith("query="));
  const word = carrier === undefined ? null : carrier.valueWord ?? carrier.word;
  const live = word !== null && (word.unreadable || word.quotedVariable);
  const inline = !hasInput && query !== undefined && !query.value.startsWith("@") && !live;
  return { inline, mutation: inline && /\bmutation\b/.test(query.value), mutations: inline ? mutationNames(query.value) : [] };
}

export function readApi(command) {
  const endpoint = command.operands[0] === undefined ? null : endpointOf(command.operands[0].value);
  const explicit = valuesOf(command, "method").at(-1);
  const fields = [...valuesOf(command, "field"), ...valuesOf(command, "raw-field")].map(splitField);
  const hasInput = valuesOf(command, "input").length > 0;
  const method = (explicit ?? (fields.length > 0 || hasInput ? "POST" : "GET")).toUpperCase();
  return { endpoint, method, fields, hasInput, graphql: endpoint === "graphql" ? readGraphql(command, fields, hasInput) : null };
}

export const apiWrites = (api) => (api.graphql === null ? !READ_METHODS.has(api.method) : api.graphql.mutation || !api.graphql.inline);

function routeRegex(route) {
  if (!routeCache.has(route)) {
    const parts = route.replace(/^\//, "").split("/").map((part) => (/^\{.*\}$/.test(part) ? "[^/]+" : escaped(part)));
    routeCache.set(route, new RegExp(`^${parts.join("/")}$`));
  }
  return routeCache.get(route);
}

export function matchApi(api, patterns) {
  if (api.graphql !== null) return api.graphql.mutations.flatMap((name) => patterns.filter((row) => row.form === "graphql" && row.name === name));
  return patterns.filter((row) => row.form === "rest" && row.method.toUpperCase() === api.method && routeRegex(row.route).test(api.endpoint ?? ""));
}

const condition = (command, entry) => entry.optionAny.some((name) => optionPresent(command, name));

const wordsOfPath = (command) => [...command.path, ...(command.unknownVerb === null ? [] : [command.unknownVerb.value]), ...command.operands.map((word) => word.value)];
const sitsOn = (path, words) => path.split(" ").every((word, index) => words[index] === word);

const mayHoldAnOption = (command) => (command.unreadable?.length ?? 0) > 0 || (command.quotedVariables?.length ?? 0) > 0;
const gatedByOption = (row) => (row.when ?? []).some((entry) => Object.keys(entry).some((key) => key.startsWith("option")));
const holdsWhen = (command, row, certain) => (row.when ?? []).every((entry) => condition(command, entry)) || (!certain && gatedByOption(row) && mayHoldAnOption(command));

export function matchGh(command, patterns, { certain = false } = {}) {
  const words = wordsOfPath(command);
  return patterns.filter((row) => row.form === "gh" && sitsOn(row.path, words) && holdsWhen(command, row, certain) && !(row.unless ?? []).some((entry) => condition(command, entry)));
}

export function actionOf(row) {
  const action = { merge: "merge", "auto-merge": "auto-merge", commit: "commit", push: row.step === "update-branch" ? "update-branch" : "push", pr: `pr-${row.step}` }[row.class] ?? null;
  if (action !== null && ACTIONS[action] === undefined) throw new Error(`pattern ${row.id} names an unknown step: ${row.step}`);
  return action;
}

export function checkPatterns(patterns) {
  const problems = [];
  for (const row of patterns) {
    if (!["gh", "graphql", "rest"].includes(row.form)) problems.push(`${row.id} has an unknown form`);
    try {
      actionOf(row);
    } catch (error) {
      problems.push(error.message);
    }
  }
  return problems;
}
