import { emptyLayer, readLayer, setKey, unsetKey, usageError, writeLayer } from "../config/layers.mjs";
import { IncompatibleFormat } from "../fs-atomic.mjs";
import { repoId } from "../identity.mjs";
import { EXIT } from "../output.mjs";
import { previewFile } from "../paths.mjs";
import { askSentence, buildPreview, readStoredPreview, verifyApply, writePreview } from "../preview.mjs";
import { layerKind, layered } from "../registry/resolve.mjs";
import { rowsOf } from "../registry/rows.mjs";
import { ANSWERS_SHAPE, planAnswers } from "./answers.mjs";
import { NOTHING_WRITTEN } from "./home.mjs";
import { namingLines } from "./naming-check.mjs";
import { identify } from "./reviewer-ids.mjs";
import { RULES_CHANGED, planRules, rulesLine, rulesNote, rulesPending, rulesPreview, rulesTouch, sameRules, writeRules } from "./rules-step.mjs";
import { closingLine } from "./token-line.mjs";

export const NOTHING_CHANGED = "Nothing was changed.";
export const LOCKS_REMOVED = "This removes all your locks in this repo.";
const afterAgree = (id) => `Nothing is changed yet. After the user agrees, run: calmer init --apply ${id}`;
const show = (value) => (typeof value === "string" ? value : JSON.stringify(value));
const refusal = (exit, lines) => ({ exit, lines, errors: lines.map((message) => ({ message })) });

export const repoLabel = (env) => (env.identity ? repoId(env.identity) : "global");
export const isAuthorityWrite = (write, registry) => write.key.startsWith("permissions.") || rowsOf(registry).get(write.key)?.sessionContext === true;

async function commitWrites(env, scope, writes) {
  if (readLayer({ ...env, scope }) === undefined) await writeLayer({ ...env, scope, layer: emptyLayer(scope, env.identity) });
  for (const write of writes) {
    if (write.op === "unset") await unsetKey({ ...env, scope, key: write.key });
    else await setKey({ ...env, scope, key: write.key, value: write.value });
  }
  if (scope === "repo") await setKey({ ...env, scope, key: "active", value: true });
}

const touchOf = (write, state) => ({ type: "config", ref: write.key, from: show(layered(state.layers, rowsOf(state.registry).get(write.key)).value), to: write.op === "unset" ? "inherit again" : show(write.value) });

async function pendingResult(env, { kind, scope, writes, touches, extra = {} }, note) {
  const preview = await buildPreview({ kind, touches, extra: { scope, writes, ...extra }, repo: repoLabel(env), session: env.session, home: env.home, now: env.now, mask: env.mask });
  await writePreview({ atomic: env.atomic, home: env.home, preview });
  const lines = [...note, askSentence(preview), afterAgree(preview.id)].filter((line) => line !== "");
  return { exit: EXIT.needsUser, lines: await Promise.all(lines.map(async (line) => String(await env.mask(line)))), data: { preview } };
}

function savedResult(state, writes, rules, notes) {
  const texts = state.copy.menu.texts;
  const saved = writes.length === 0 ? [state.scope === "repo" ? texts["NONE-PROJECT"] : texts["NONE-DEFAULTS"]] : [`Saved ${writes.length} choice${writes.length === 1 ? "" : "s"} in ${state.scope === "global" ? "your defaults" : state.scope === "org" ? "the organization" : "this project"}.`];
  const current = rules !== null && rules.folderExists ? [rulesLine({ status: "unchanged", path: rules.path })] : [];
  const closing = closingLine(writes);
  return { exit: EXIT.ok, lines: [...saved, ...notes, ...current, closing], data: { layer: state.scope, writes: writes.map(({ key, op }) => ({ key, op })), closing } };
}

export async function answersResult(text, env, state) {
  let document;
  try {
    document = JSON.parse(text);
  } catch {
    throw usageError(ANSWERS_SHAPE);
  }
  const plan = planAnswers(state, document);
  if (plan.problems.length > 0) return refusal(EXIT.usage, [...plan.problems, NOTHING_WRITTEN]);
  const { writes, notes: identified } = await identify(env, plan);
  const notes = [...identified, ...namingLines(env, state, writes)];
  const rules = plan.rules === true ? planRules(env, state.scope, writes) : null;
  const fileWanted = rulesPending(rules);
  if (writes.some((write) => isAuthorityWrite(write, env.registry)) || fileWanted) {
    const touches = [...writes.map((write) => touchOf(write, state)), ...(fileWanted ? [rulesTouch(rules)] : [])];
    const extra = fileWanted ? { codexRules: rulesPreview(rules) } : {};
    return pendingResult(env, { kind: "init-apply", scope: state.scope, writes, touches, extra }, [...notes, ...(fileWanted ? rulesNote(rules) : [])]);
  }
  await commitWrites(env, state.scope, writes);
  return savedResult(state, writes, rules, notes);
}

export async function declineResult(env, state) {
  if (env.identity == null) throw usageError("calmer init --decline switches Calmer off for one repository: run it inside that repository");
  const repoLayer = state.layers.find((layer) => layerKind(layer) === "repo");
  if (repoLayer?.active !== true) {
    await setKey({ ...env, scope: "repo", key: "active", value: false });
    return { exit: EXIT.ok, lines: ["Calmer stays off in this repository. Nothing else was changed."], data: { active: false } };
  }
  const touches = [{ type: "config", ref: "active", from: "true", to: "false" }];
  return pendingResult(env, { kind: "init-decline", scope: "repo", writes: [], touches }, [LOCKS_REMOVED]);
}

function appliedResult(stored, written, closing) {
  const sentence = askSentence(stored);
  const lines = [...(sentence === "" ? [] : [`Applied: ${sentence}`]), ...(written === null ? [] : [rulesLine(written)]), ...(closing === null ? [] : [closing])];
  return { exit: EXIT.ok, lines, data: { applied: stored.touches, ...(written === null ? {} : { codexRules: written }), ...(closing === null ? {} : { closing }) } };
}

async function applyInit(stored, env) {
  const rules = stored.codexRules === undefined ? null : planRules(env, stored.scope, stored.writes);
  if (rules !== null && !sameRules(rules, stored.codexRules)) return refusal(EXIT.error, [RULES_CHANGED]);
  await commitWrites(env, stored.scope, stored.writes);
  const written = rules === null ? null : await writeRules(env, rules);
  return appliedResult(stored, written, closingLine(stored.writes));
}

async function applyKind(stored, env) {
  if (stored.kind === "init-decline") {
    await setKey({ ...env, scope: "repo", key: "active", value: false });
    return appliedResult(stored, null, null);
  }
  if (stored.kind === "init-apply") return applyInit(stored, env);
  return refusal(EXIT.error, ["calmer: this preview is not an init change"]);
}

export async function applyStored(id, env) {
  let stored = null;
  try {
    stored = readStoredPreview({ atomic: env.atomic, home: env.home, id });
  } catch (error) {
    if (error instanceof IncompatibleFormat) throw error;
  }
  if (stored === null) return refusal(EXIT.error, [`calmer: there is no preview with the id ${id}`]);
  const verdict = verifyApply({ preview: stored, id, now: env.now, repo: repoLabel(env), session: env.session, home: env.home });
  if (!verdict.ok) return refusal(EXIT.error, [verdict.message]);
  const result = await applyKind(stored, env);
  if (result.exit === EXIT.ok) env.atomic.removeKind("preview", previewFile(env.home, id));
  return result;
}
