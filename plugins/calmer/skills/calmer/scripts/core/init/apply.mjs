import { emptyLayer, readLayer, setKey, unsetKey, usageError, writeLayer } from "../config/layers.mjs";
import { repoId } from "../identity.mjs";
import { EXIT } from "../output.mjs";
import { previewFile } from "../paths.mjs";
import { askSentence, buildPreview, readStoredPreview, verifyApply, writePreview } from "../preview.mjs";
import { layerKind, layered } from "../registry/resolve.mjs";
import { rowsOf } from "../registry/rows.mjs";
import { ANSWERS_SHAPE, planAnswers } from "./answers.mjs";
import { NOTHING_WRITTEN } from "./home.mjs";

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

async function pendingResult(env, { kind, scope, writes, touches }, note) {
  const preview = await buildPreview({ kind, touches, extra: { scope, writes }, repo: repoLabel(env), session: env.session, home: env.home, now: env.now, mask: env.mask });
  await writePreview({ atomic: env.atomic, home: env.home, preview });
  const lines = [...note, askSentence(preview), afterAgree(preview.id)];
  return { exit: EXIT.needsUser, lines: await Promise.all(lines.map(async (line) => String(await env.mask(line)))), data: { preview } };
}

function savedResult(state, writes) {
  const texts = state.copy.menu.texts;
  const lines = writes.length === 0 ? [state.scope === "repo" ? texts["NONE-PROJECT"] : texts["NONE-DEFAULTS"]] : [`Saved ${writes.length} choice${writes.length === 1 ? "" : "s"} in ${state.scope === "global" ? "your defaults" : state.scope === "org" ? "the organization" : "this project"}.`];
  return { exit: EXIT.ok, lines, data: { layer: state.scope, writes: writes.map(({ key, op }) => ({ key, op })) } };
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
  if (plan.writes.some((write) => isAuthorityWrite(write, env.registry))) {
    const touches = plan.writes.map((write) => touchOf(write, state));
    return pendingResult(env, { kind: "init-apply", scope: state.scope, writes: plan.writes, touches }, []);
  }
  await commitWrites(env, state.scope, plan.writes);
  return savedResult(state, plan.writes);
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

export async function applyStored(id, env) {
  let stored = null;
  try {
    stored = readStoredPreview({ atomic: env.atomic, home: env.home, id });
  } catch {
    stored = null;
  }
  if (stored === null) return refusal(EXIT.error, [`calmer: there is no preview with the id ${id}`]);
  const verdict = verifyApply({ preview: stored, id, now: env.now, repo: repoLabel(env), session: env.session, home: env.home });
  if (!verdict.ok) return refusal(EXIT.error, [verdict.message]);
  if (stored.kind === "init-decline") await setKey({ ...env, scope: "repo", key: "active", value: false });
  else if (stored.kind === "init-apply") await commitWrites(env, stored.scope, stored.writes);
  else return refusal(EXIT.error, ["calmer: this preview is not an init change"]);
  env.atomic.removeKind("preview", previewFile(env.home, id));
  return { exit: EXIT.ok, lines: [`Applied: ${askSentence(stored)}`], data: { applied: stored.touches } };
}
