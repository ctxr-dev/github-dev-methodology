import { MATCHER_NAMES, matchRemoteRefForm, matchRemoteRefPath, remoteRefNearMisses } from "./remote-refs.mjs";
import { matchSendForm } from "./send-forms.mjs";
import { LONG_NAME_RULES } from "./send-names.mjs";
import { isAllowedHookEnv, mcpTierOf } from "./hook-data.mjs";

const ENTRY_KINDS = ["tree", "ancestor", "file", "files", "glob", "whole-folder", "project", "record"];
const VERDICTS = ["ask", "deny"];
const PLACEHOLDER = /[{]([A-Za-z]+)[}]/g;
const HOME_VARIABLE_ROOTS = ["claudeHome", "codexHome", "ompAgent", "ompRoot"];
const SEND_CLASSES = ["local", "push", "network", "publish"];

const show = (words) => words.join(" ");

export function checkRemoteRefs(data) {
  const where = "remote-refs.json";
  const problems = [];
  const seen = new Set();
  for (const form of data.forms) {
    if (seen.has(form.id)) problems.push(where + ": the form " + form.id + " is listed twice");
    seen.add(form.id);
    if (!MATCHER_NAMES.includes(form.match)) problems.push(where + ": the form " + form.id + " names the unknown matcher " + form.match);
    if (!Array.isArray(form.pairs) || form.pairs.length === 0) problems.push(where + ": the form " + form.id + " carries no verb-and-subcommand pair");
    if (!Array.isArray(form.positives) || form.positives.length === 0) problems.push(where + ": the form " + form.id + " has no positive case");
    if (!MATCHER_NAMES.includes(form.match)) continue;
    for (const words of form.positives ?? []) {
      const found = matchRemoteRefForm(words, data);
      if (found !== form.id) problems.push(where + ": the positive [" + show(words) + "] of " + form.id + " is read as " + (found ?? "no form"));
    }
  }
  for (const words of remoteRefNearMisses(data)) {
    const found = matchRemoteRefForm(words, data);
    if (found !== null) problems.push(where + ": the near miss [" + show(words) + "] is read as " + found);
  }
  const dirs = ["/g/.git", "/c/.git"];
  const fill = (path) => path.replace("{gitdir}", dirs[0]).replace("{commondir}", dirs[1]);
  for (const path of data.files.positives) if (matchRemoteRefPath(fill(path), data, dirs) === null) problems.push(where + ": the file positive " + path + " is not matched");
  for (const path of data.files.nearMisses) if (matchRemoteRefPath(fill(path), data, dirs) !== null) problems.push(where + ": the file near miss " + path + " is matched");
  return problems;
}

export function checkSendForms(data) {
  const where = "send-forms.json";
  const problems = [];
  const owned = data.classes.filter((entry) => entry.owner === "authority-core").map((entry) => entry.id);
  if (data.classes.length !== 7) problems.push(where + ": the send class has " + data.classes.length + " classes, not seven");
  for (const form of data.forms) {
    if (!SEND_CLASSES.includes(form.class) || !owned.includes(form.class)) problems.push(where + ": the form " + form.id + " has the class " + form.class + ", which the authority core does not own");
    if (!Array.isArray(form.pairs) || form.pairs.length === 0) problems.push(where + ": the form " + form.id + " carries no verb-and-subcommand pair");
    if (form.longNames !== undefined && !LONG_NAME_RULES.includes(form.longNames)) problems.push(where + ": the form " + form.id + " has the unknown long-name rule " + form.longNames);
    for (const words of form.positives) {
      const found = matchSendForm(words, data.forms);
      if (found?.id !== form.id) problems.push(where + ": the positive [" + show(words) + "] of " + form.id + " is read as " + (found?.id ?? "no form"));
    }
    for (const words of form.nearMisses) {
      const found = matchSendForm(words, data.forms);
      if (found !== null) problems.push(where + ": the near miss [" + show(words) + "] is read as " + found.id);
    }
  }
  const readOnly = data.ghReadOnly;
  if (!Array.isArray(readOnly) || readOnly.length === 0) problems.push(where + ": ghReadOnly is not a non-empty list");
  else {
    for (const entry of readOnly) if (typeof entry !== "string" || entry.trim() === "" || entry !== entry.trim()) problems.push(where + ": the ghReadOnly entry " + JSON.stringify(entry) + " is not a plain command path");
    if (new Set(readOnly).size !== readOnly.length) problems.push(where + ": ghReadOnly holds a path twice");
  }
  return problems;
}

export function checkHookData({ hookEnvAllow, hookSwitches, mcpWriteTools }) {
  const problems = [];
  for (const name of hookEnvAllow.positives) if (!isAllowedHookEnv(name, hookEnvAllow)) problems.push("hook-env-allow.json: " + name + " is not allowed");
  for (const name of hookEnvAllow.nearMisses) if (isAllowedHookEnv(name, hookEnvAllow)) problems.push("hook-env-allow.json: " + name + " is allowed");
  for (const name of mcpWriteTools.positives) if (mcpTierOf(name, mcpWriteTools) !== "write") problems.push("mcp-write-tools.json: " + name + " is not a write name");
  for (const name of mcpWriteTools.nearMisses) if (mcpTierOf(name, mcpWriteTools) !== "read") problems.push("mcp-write-tools.json: " + name + " is a write name");
  for (const [client, entry] of Object.entries(hookSwitches.clients)) {
    if (!Array.isArray(entry.binaries) || entry.binaries.length === 0) problems.push("hook-switches.json: " + client + " names no binary");
    for (const spec of [...entry.flags, ...entry.env]) if (!hookSwitches.effects.includes(spec.effect)) problems.push("hook-switches.json: " + client + " " + (spec.flag ?? spec.name) + " has the unknown effect " + spec.effect);
  }
  return problems;
}

const placeholdersOf = (text) => [...text.matchAll(PLACEHOLDER)].map((match) => match[1]);

function checkEntry(entry, known) {
  const problems = [];
  const at = "protected-paths.json: " + entry.id;
  if (!ENTRY_KINDS.includes(entry.kind)) problems.push(at + " has the unknown kind " + entry.kind);
  if (!VERDICTS.includes(entry.verdict)) problems.push(at + " has the unknown verdict " + entry.verdict);
  if (!Array.isArray(entry.paths) || entry.paths.length === 0) problems.push(at + " lists no path");
  if (!Array.isArray(entry.writes) || entry.writes.length === 0) problems.push(at + " has no write case");
  if (!Array.isArray(entry.passes) || entry.passes.length === 0) problems.push(at + " has no near miss");
  for (const text of [...(entry.paths ?? []), ...(entry.writes ?? []), ...(entry.passes ?? [])]) {
    for (const name of placeholdersOf(text)) if (!known.includes(name)) problems.push(at + " uses the unknown variable {" + name + "}");
  }
  if (entry.kind === "project") {
    for (const path of entry.paths ?? []) if (path.startsWith("/") || !path.includes("/")) problems.push(at + " matches " + path + ", which is a bare file name or an absolute path");
  }
  return problems;
}

export function checkProtectedPaths(data, hookSwitches) {
  const problems = [];
  const ids = new Set();
  for (const entry of data.entries) {
    if (ids.has(entry.id)) problems.push("protected-paths.json: the entry " + entry.id + " is listed twice");
    ids.add(entry.id);
    problems.push(...checkEntry(entry, data.templateVariables));
  }
  const moving = new Set(Object.values(hookSwitches.clients).flatMap((client) => client.env).filter((spec) => spec.effect.startsWith("moves-")).map((spec) => spec.name));
  for (const root of HOME_VARIABLE_ROOTS) {
    for (const name of data.roots[root]?.variables ?? []) if (!moving.has(name)) problems.push("protected-paths.json: the home variable " + name + " of " + root + " is not a moving variable in hook-switches.json");
  }
  return problems;
}

export function checkReaders(data) {
  const problems = [];
  for (const name of data.readers) if (name.includes("/")) problems.push("readers.json: " + name + " has a slash, so it cannot be a bare reader");
  for (const { name } of data.notReaders) if (data.readers.includes(name)) problems.push("readers.json: " + name + " is both a reader and a non-reader");
  return problems;
}
