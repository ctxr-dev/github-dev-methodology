import { guard } from "./guard-store.mjs";
import { candidateVerbs } from "./commands.mjs";
import { actionOf, apiWrites, matchApi, matchGh, readApi } from "./gh-operations.mjs";
import { shippedTables } from "./option-tables.mjs";
import { commandFormsOf, npmFormsOf } from "./patterns-git.mjs";
import { callRewritesRemote } from "./remote-rewrite.mjs";

const UNLISTED_WRITE_ROW = { id: "rest-unlisted-write" };

const carriesText = (api) => api.graphql === null && apiWrites(api) && (api.fields.length > 0 || api.hasInput);

const hit = (action, id, segment, command, extra = {}) => ({ action, id, segment, command, api: null, form: "other", step: null, ...extra });

function mergeForm(command, action) {
  if (action !== "merge" && action !== "auto-merge") return "other";
  if (command.tool === "calmer") return "calmer-merge";
  return command.canonical === "pr merge" ? "gh-pr-merge" : "other";
}

function readingsOf(command, tables) {
  if (command.speculative === true) return [command];
  if (command.tool === "git" && command.verbUnreadable) return candidateVerbs(command, tables).map((verb) => ({ ...command, verb, verbUnreadable: false }));
  if (command.tool === "gh" && command.verbUnreadable) {
    const base = command.unknownVerb === null ? command.path.slice(0, -1) : command.path;
    return candidateVerbs(command, tables).map((verb) => ({ ...command, path: [...base, verb], canonical: [...base, verb].join(" "), unknownVerb: null, verbUnreadable: false }));
  }
  return [command];
}

function hostRowsOf(command, patterns) {
  if (command.tool !== "gh") return { api: null, rows: [] };
  const api = command.canonical === "api" ? readApi(command) : null;
  return { api, rows: api === null ? matchGh(command, patterns) : matchApi(api, patterns) };
}

function fromForms(segment, command) {
  return commandFormsOf(command).filter((form) => form.gate !== true).map((form) => hit(form.action, form.id, segment, command, { form: mergeForm(command, form.action) }));
}

const closesByState = (row, api) => api !== null && row.form === "rest" && row.step === "edit" && api.fields.some((field) => field.name === "state" && field.value.toLowerCase() === "closed");

function fromPatterns(segment, command, patterns) {
  const { api, rows } = hostRowsOf(command, patterns);
  return rows.filter((row) => actionOf(row) !== null).map((row) => {
    const action = closesByState(row, api) ? "pr-close" : actionOf(row);
    return hit(action, row.id, segment, command, { api, step: row.issue === true ? "issue" : null, form: api === null ? mergeForm(command, action) : "other" });
  });
}

export function lockHits(unit, context, tables = shippedTables()) {
  if (unit.call === null) return [];
  const markers = context.markers ?? [];
  const hits = [];
  for (const segment of unit.call.segments) {
    for (const form of npmFormsOf(segment, markers)) hits.push(hit(form.action, form.id, segment, segment.commands[0] ?? null, { form: "other" }));
    for (const reading of segment.commands) {
      for (const command of readingsOf(reading, tables)) hits.push(...fromForms(segment, command), ...fromPatterns(segment, command, context.patterns));
    }
  }
  const pushes = hits.filter((entry) => entry.action === "push");
  if (pushes.length === 0) return hits;
  const rewritesRemote = callRewritesRemote(unit, context);
  return hits.map((entry) => (entry.action === "push" ? { ...entry, rewritesRemote } : entry));
}

const REPO_PUSH_ROW = { id: "gh-repo-create-push" };
const GH_UNLISTED_ROW = { id: "gh-unlisted" };

const pushesNewRepo = (command) => command.tool === "gh" && command.canonical === "repo create" && command.options.some((option) => option.names.includes("push"));

const readOnlyGh = (command) => (command.canonical === "" ? command.unknownVerb === null : guard().sendForms.ghReadOnly.some((entry) => command.canonical === entry || command.canonical.startsWith(`${entry} `)));

const isPlainGh = (command, api) => command.tool === "gh" && command.speculative !== true && api === null;

export function hostSendRows(unit, context, tables = shippedTables()) {
  if (unit.call === null) return [];
  const found = [];
  for (const segment of unit.call.segments) {
    const before = found.length;
    let unlisted = null;
    let readOnly = false;
    for (const reading of segment.commands) {
      for (const command of readingsOf(reading, tables)) {
        const { api, rows } = hostRowsOf(command, context.patterns);
        for (const row of rows) if (row.send === true) found.push({ row, segment, command, api, class: api === null ? "gh-text" : "gh-api" });
        if (api !== null && rows.length === 0 && command.speculative !== true && carriesText(api)) found.push({ row: UNLISTED_WRITE_ROW, segment, command, api, class: "gh-api" });
        if (pushesNewRepo(command)) found.push({ row: REPO_PUSH_ROW, segment, command, api, class: "gh-text" });
        if (isPlainGh(command, api)) {
          if (readOnlyGh(command)) readOnly = true;
          else unlisted ??= command;
        }
      }
    }
    if (unlisted !== null && !readOnly && found.length === before) found.push({ row: GH_UNLISTED_ROW, segment, command: unlisted, api: null, class: "gh-text" });
  }
  return found;
}

export function apiWriteOf(command) {
  if (command.tool !== "gh" || command.canonical !== "api") return null;
  const api = readApi(command);
  return apiWrites(api) ? api : null;
}
