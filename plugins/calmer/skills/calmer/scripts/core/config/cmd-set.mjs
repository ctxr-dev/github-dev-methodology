import { IncompatibleFormat } from "../fs-atomic.mjs";
import { repoId } from "../identity.mjs";
import { EXIT } from "../output.mjs";
import { previewFile } from "../paths.mjs";
import { askSentence, buildPreview, readStoredPreview, verifyApply, writePreview } from "../preview.mjs";
import { LAYERS, rowsOf, schemaOf } from "../registry/rows.mjs";
import { layered } from "../registry/resolve.mjs";
import { usageResult } from "./failure.mjs";
import { describeProblems, readLayer, readLayers, setKey, unsetKey, usageError } from "./layers.mjs";
import { codexRulesInputs, globalEntries } from "../init/codex-inputs.mjs";
import { refreshCodexRules } from "../init/codex-rules.mjs";
import { rulesLine } from "../init/rules-step.mjs";
import { affectedBy } from "./repo-list.mjs";
import { filterSessionText } from "./session-text.mjs";

const SET_USAGE = "usage: calmer config set --scope global|org|repo <key> <value>  |  calmer config set --apply <preview-id>";
const UNSET_USAGE = "usage: calmer config unset --scope global|org|repo <key> [<entry>]";
const display = (value) => (typeof value === "string" ? value : JSON.stringify(value));
const repoLabel = (env) => (env.identity ? repoId(env.identity) : "global");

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
}

function previewNeeded({ key, row, scope, lowering }) {
  return key.startsWith("permissions.") || row.sessionContext === true || scope !== "repo" || lowering;
}

async function makePreview({ env, key, scope, value, from, row }) {
  const lists = scope === "repo" ? {} : affectedBy({ home: env.home, scope, identity: env.identity, key });
  const preview = await buildPreview({ kind: "config-set", touches: [{ type: "config", ref: key, from, to: display(value) }], extra: { key, scope, value, ...lists }, repo: repoLabel(env), session: env.session, home: env.home, now: env.now, mask: env.mask });
  await writePreview({ atomic: env.atomic, home: env.home, preview });
  const lines = [];
  if (row.sessionContext) lines.push(`set ${key} to this text, which every later session will show to the agent: ${preview.touches[0].to}`);
  lines.push(askSentence(preview));
  if (preview.affected?.length > 0) lines.push(`changes the value in: ${preview.affected.join(", ")}`);
  if (preview.unaffected?.length > 0) lines.push(`unaffected, because they override it: ${preview.unaffected.join(", ")}`);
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
  needIdentity(env, scope);
  const value = row.sessionContext ? checkedText(row, key, filterSessionText(text)) : parseValue(row, key, text);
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
  let stored = null;
  try {
    stored = readStoredPreview({ atomic: env.atomic, home: env.home, id });
  } catch (error) {
    if (error instanceof IncompatibleFormat) throw error;
  }
  if (stored === null) return { exit: EXIT.error, lines: [`calmer: there is no preview with the id ${id}`] };
  const verdict = verifyApply({ preview: stored, id, now: env.now, repo: repoLabel(env), session: env.session, home: env.home });
  if (!verdict.ok) return { exit: EXIT.error, lines: [verdict.message] };
  if (stored.kind !== "config-set") return { exit: EXIT.error, lines: ["calmer: this preview is not a config write"] };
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
  if (key.startsWith("permissions.")) return usageResult(`calmer: ${key} is a lock: change it with calmer config set, which asks the user first`);
  needIdentity(env, parsed.scope);
  const { changed } = await unsetKey({ ...env, scope: parsed.scope, key, entry });
  const target = entry === undefined ? key : `${key}.${entry}`;
  return { exit: EXIT.ok, lines: [changed ? `${target} now inherits again (${parsed.scope})` : `${target} had no override on ${parsed.scope}`], data: { key, entry: entry ?? null, scope: parsed.scope, changed } };
}
