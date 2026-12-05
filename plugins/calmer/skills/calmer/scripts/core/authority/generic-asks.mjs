import { parseArgv } from "./argv-forms.mjs";
import { apiWrites, matchApi, matchGh, readApi } from "./gh-operations.mjs";
import { gitPatterns } from "./patterns-git.mjs";

const capital = (text) => text[0].toUpperCase() + text.slice(1);
const ask = (id, label, effect) => ({ decision: "ask", rule: id, reason: `${id}: ${capital(label)}? ${effect}. Continue?`, action: label });

const commandsOf = (unit) => (unit.call === null ? [] : unit.call.segments.flatMap((segment) => segment.commands.map((command) => ({ segment, command }))));
const segmentsOf = (unit) => (unit.call === null ? [] : unit.call.segments);
const apiCalls = (unit) => commandsOf(unit).filter(({ command }) => command.tool === "gh" && command.canonical === "api" && !command.speculative).map(({ command }) => readApi(command));
const aliasWrite = (config) => (["set", "unset"].includes(config.action) && config.key?.startsWith("alias.")) || config.sections.includes("alias");

function unlisted(api, patterns) {
  if (api.graphql !== null) return api.graphql.mutations.length === 0 || api.graphql.mutations.some((name) => !patterns.some((row) => row.form === "graphql" && row.name === name));
  return matchApi(api, patterns).length === 0;
}

const isWrite = (method) => !["GET", "HEAD"].includes(String(method ?? "GET").toUpperCase());

function toolWrites(name, words, tool) {
  const parsed = parseArgv(words, { valueOptions: tool.valueOptions });
  if (name === "curl" || name === "wget") return parsed.options.some((option) => (tool.method.includes(option.name) && isWrite(option.value)) || tool.body.includes(option.name));
  if (name === "http" || name === "https") return /^[A-Za-z]+$/.test(words[0] ?? "") && isWrite(words[0]) ? true : words.some((word) => /^[^/:\s-][^\s]*(=|:=|==@|=@)/.test(word) && !word.includes("://"));
  const text = words.join(" ").toLowerCase();
  return gitPatterns().textWrites.some((token) => text.includes(token));
}

function apiToolHit(segment, data) {
  const name = segment.program?.name;
  const tool = data.apiTools[name];
  if (tool === undefined) return false;
  const words = segment.words.slice(1).map((word) => word.value);
  return words.some((word) => data.apiHosts.some((host) => word.includes(host))) && toolWrites(name, words, tool);
}

const data = () => gitPatterns();

const pathRow = (entry) => ({
  id: entry.id,
  match: (unit) => (commandsOf(unit).some(({ command }) => command.tool === "gh" && entry.paths.includes(command.canonical)) ? ask(entry.id, entry.label, entry.effect) : null),
});

const rowOf = (id, label, effect, holds) => ({ id, match: (unit, context) => (holds(unit, context) ? ask(id, label, effect) : null) });

const adminRowsOf = (context) => (context.patterns ?? []).filter((row) => row.class === "admin");
const adminGh = (unit, context) => commandsOf(unit).some(({ command }) => command.tool === "gh" && matchGh(command, adminRowsOf(context)).length > 0);

export const genericAskRows = [
  ...data().asks.map(pathRow),
  rowOf("ask-git-alias", "change a git alias", "This adds a shortcut that can hide a command from Calmer", (unit) => commandsOf(unit).some(({ command }) => command.tool === "git" && command.config !== null && aliasWrite(command.config))),
  rowOf("ask-raw-gh-token", "use a raw GitHub token", "This puts the token of your GitHub account into a command", (unit) => segmentsOf(unit).some((segment) => segment.vars.some((variable) => variable.name === "GH_TOKEN"))),
  rowOf("ask-gh-graphql-body", "send a GitHub query that Calmer cannot read", "The query comes from a file or a variable, so Calmer cannot tell what it changes", (unit) => apiCalls(unit).some((api) => api.graphql !== null && !api.graphql.inline)),
  rowOf("ask-unlisted-write", "send a GitHub write that Calmer does not know", "No rule names this write, so Calmer cannot tell what it changes", (unit, context) => apiCalls(unit).some((api) => apiWrites(api) && !(api.graphql !== null && !api.graphql.inline) && unlisted(api, context.patterns))),
  rowOf("ask-gh-api-write", "write to GitHub directly", "This changes something on GitHub without a gh command that Calmer knows", (unit, context) => apiCalls(unit).some((api) => apiWrites(api) && !(api.graphql !== null && !api.graphql.inline) && !unlisted(api, context.patterns))),
  rowOf("ask-gh-admin", "change the settings of a repository", "This changes the repository itself, its secrets, its variables or its deploy keys", adminGh),
  rowOf("ask-github-api-tool", "call the GitHub API with a tool", "This sends a write to the GitHub API without a gh command that Calmer knows", (unit) => segmentsOf(unit).some((segment) => apiToolHit(segment, data()))),
];
