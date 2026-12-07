import { isAbsolute } from "node:path";
import { EXIT } from "../output.mjs";
import { WORKTREES_ROOT_KEY, previewFile, realpathOf, worktreesRootOverlap } from "../paths.mjs";
import { askSentence, buildPreview, writePreview } from "../preview.mjs";
import { LAYERS, rowsOf, schemaOf } from "../registry/rows.mjs";
import { layered } from "../registry/resolve.mjs";
import { openPreview, repoLabel } from "./apply-preview.mjs";
import { NEEDS_YOU } from "./cmd-guard.mjs";
import { usageResult } from "./failure.mjs";
import { NO_ORG_LAYER, describeProblems, readLayer, readLayers, setKey, unsetKey, usageError } from "./layers.mjs";
import { codexRulesInputs, globalEntries } from "../init/codex-inputs.mjs";
import { refreshCodexRules } from "../init/codex-rules.mjs";
import { rulesLine } from "../init/rules-step.mjs";
import { affectedBy } from "./repo-list.mjs";
import { filterSessionText } from "./session-text.mjs";

const SET_USAGE = "usage: calmer config set --scope global|org|repo <key> <value>  |  calmer config set --apply <preview-id>";
const UNSET_USAGE = "usage: calmer config unset --scope global|org|repo <key> [<entry>]";
const display = (value) => (typeof value === "string" ? value : JSON.stringify(value));
const refusesRoot = (key, env) => key === WORKTREES_ROOT_KEY && (env.exec.clientAncestor() !== null || env.isTerminal !== true);

function folderOf(key, value, env) {
  if (key !== WORKTREES_ROOT_KEY) return value;
  if (typeof value !== "string" || !isAbsolute(value)) throw usageError(`${key} must be an absolute folder, for example /Users/you/Calmer/worktrees`);
  const folder = realpathOf(value);
  if (worktreesRootOverlap(env.home, folder) !== null) throw usageError(`${key} must not overlap the Calmer home ${env.home}: choose a folder that is not inside it and does not hold it. Nothing was written.`);
  return folder;
}

function parseArgs(args) {
  const parsed = { positional: [] };
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--scope" || args[index] === "--apply") {
      parsed[args[index].slice(2)] = args[index + 1];
      index += 1;
    } else parsed.positional.push(args[index]);
  }
  return parsed;
}

function parseValue(row, key, text) {
  const check = schemaOf(row.type);
  const candidates = [];
  try {
    candidates.push(JSON.parse(text));
  } catch {
    candidates.length = 0;
  }
  candidates.push(text);
  for (const candidate of candidates) if (check(candidate).length === 0) return candidate;
  throw usageError(describeProblems(row, key, check(candidates[0])));
}

function checkedText(row, key, text) {
  const problems = schemaOf(row.type)(text);
  if (problems.length > 0) throw usageError(describeProblems(row, key, problems));
  return text;
}

function needIdentity(env, scope) {
  if (scope !== "global" && !env.identity) throw usageError(`the ${scope} layer belongs to a repository: run this inside one`);
  if (scope === "org" && env.identity.host === "local") throw usageError(NO_ORG_LAYER);
}

function previewNeeded({ key, row, scope, lowering }) {
  return key.startsWith("permissions.") || row.sessionContext === true || scope !== "repo" || lowering;
}

async function makePreview({ env, key, scope, value, from, row }) {
  const lists = scope === "repo" ? {} : affectedBy({ home: env.home, scope, identity: env.identity, row, value });
  const preview = await buildPreview({ kind: "config-set", touches: [{ type: "config", ref: key, from, to: display(value) }], extra: { key, scope, value, ...lists }, repo: repoLabel(env), session: env.session, home: env.home, now: env.now, mask: env.mask });
  await writePreview({ atomic: env.atomic, home: env.home, preview });
  const lines = [];
  if (row.sessionContext) lines.push(`set ${key} to this text, which every later session will show to the agent: ${preview.touches[0].to}`);
  lines.push(askSentence(preview));
  if (preview.affected?.length > 0) lines.push(`changes the value in: ${preview.affected.join(", ")}`);
  if (preview.unaffected?.length > 0) lines.push(`unaffected, because their value does not change: ${preview.unaffected.join(", ")}`);
  if (preview.unreadable?.length > 0) lines.push(`not listed, because their layer could not be read: ${preview.unreadable.join(", ")}`);
  lines.push(`Nothing is changed yet. After the user agrees, run: calmer config set --apply ${preview.id}`);
  return { exit: EXIT.needsUser, lines: await Promise.all(lines.map(async (line) => String(await env.mask(line)))), data: { preview } };
}

async function planSet(parsed, env) {
  const [key, text] = parsed.positional;
  const { scope } = parsed;
  if (!LAYERS.includes(scope)) throw usageError(`"${scope}" is not a scope: use ${LAYERS.join(", ")}`);
  const row = rowsOf(env.registry).get(key);
  if (row === undefined) throw usageError(`the key ${key} is not in the registry`);
  if (!row.layers.includes(scope)) throw usageError(`the key ${key} may live only on ${row.layers.join(", ")}, not on ${scope}`);
  if (refusesRoot(key, env)) return { exit: EXIT.error, lines: [NEEDS_YOU] };
  needIdentity(env, scope);
  const value = folderOf(key, row.sessionContext ? checkedText(row, key, filterSessionText(text)) : parseValue(row, key, text), env);
  const repoLayer = scope === "repo" ? readLayer({ ...env, scope: "repo" }) : undefined;
  const lowering = key === "active" && value === false && repoLayer?.active === true;
  if (!previewNeeded({ key, row, scope, lowering })) {
    await setKey({ ...env, scope, key, value });
    return { exit: EXIT.ok, lines: [`${key} = ${display(value)} (${scope})`], data: { key, scope, value } };
  }
  const from = key === "active" ? String(repoLayer?.active === true) : display(layered(readLayers(env), row).value);
  return makePreview({ env, key, scope, value, from, row });
}

const isLock = (scope, key) => scope === "global" && key.startsWith("permissions.");

function refreshRules(env) {
  const global = globalEntries(readLayer({ ...env, scope: "global" })?.set);
  return refreshCodexRules({ ...codexRulesInputs(env), global });
}

async function applyPreview(id, env) {
  const opened = openPreview({ id, env, kind: "config-set", what: "a config write" });
  if (opened.stored === undefined) return opened;
  const stored = opened.stored;
  if (refusesRoot(stored.key, env)) return { exit: EXIT.error, lines: [NEEDS_YOU] };
  needIdentity(env, stored.scope);
  await setKey({ ...env, scope: stored.scope, key: stored.key, value: stored.value });
  const codexRules = isLock(stored.scope, stored.key) ? await refreshRules(env) : null;
  env.atomic.removeKind("preview", previewFile(env.home, id));
  const lines = [`${stored.key} = ${display(stored.value)} (${stored.scope})`, ...(codexRules?.status === "updated" ? [rulesLine(codexRules)] : [])];
  return { exit: EXIT.ok, lines, data: { key: stored.key, scope: stored.scope, value: stored.value, ...(codexRules === null ? {} : { codexRules }) } };
}

export async function runSet(args, env) {
  const parsed = parseArgs(args);
  if (parsed.apply !== undefined) return applyPreview(parsed.apply, env);
  if (parsed.scope === undefined || parsed.positional.length !== 2) return usageResult(SET_USAGE);
  return planSet(parsed, env);
}

export async function runUnset(args, env) {
  const parsed = parseArgs(args);
  const [key, entry] = parsed.positional;
  if (!LAYERS.includes(parsed.scope) || key === undefined || parsed.positional.length > 2) return usageResult(UNSET_USAGE);
  if (refusesRoot(key, env)) return { exit: EXIT.error, lines: [NEEDS_YOU] };
  if (key.startsWith("permissions.")) return usageResult(`calmer: ${key} is a lock: change it with calmer config set, which asks the user first`);
  needIdentity(env, parsed.scope);
  const { changed } = await unsetKey({ ...env, scope: parsed.scope, key, entry });
  const target = entry === undefined ? key : `${key}.${entry}`;
  return { exit: EXIT.ok, lines: [changed ? `${target} now inherits again (${parsed.scope})` : `${target} had no override on ${parsed.scope}`], data: { key, entry: entry ?? null, scope: parsed.scope, changed } };
}
