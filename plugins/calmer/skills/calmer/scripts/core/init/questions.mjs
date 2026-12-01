import { optionOf as namingOptionOf } from "../naming/modes.mjs";
import { layerKind, layered } from "../registry/resolve.mjs";
import { rowsOf } from "../registry/rows.mjs";
import { CARDS, LOCK_KEYS, postureOf } from "./cards.mjs";
import { reviewerChoiceOf } from "./reviewer-map.mjs";

export const RANK = Object.freeze({ global: 0, org: 1, repo: 2 });
export const OWN_MIX_ID = "own-mix";
export const RULES_VIA = "codex-rules";
const NO_KEYS = Object.freeze({ keys: Object.freeze([]), rows: Object.freeze([]) });
const NAMING_KINDS = Object.freeze({ "naming.branch": "branch", "naming.title": "title", "naming.body": "body" });
const VERBS = Object.freeze({ global: "use", org: "uses", repo: "uses" });
const sameValue = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const defaultOption = (question) => question.options.find((option) => option.default === true)?.id;

export const namingKind = (row) => NAMING_KINDS[row.id];
export const layersAbove = (layers, scope) => layers.filter((layer) => RANK[layerKind(layer)] < RANK[scope]);

export function bindingOf(registry, question) {
  if (question.via === RULES_VIA) return NO_KEYS;
  const rows = rowsOf(registry);
  if (question.via === "card") return LOCK_KEYS.every((key) => rows.has(key)) ? { keys: [...LOCK_KEYS], rows: LOCK_KEYS.map((key) => rows.get(key)) } : null;
  const row = (question.key == null ? undefined : rows.get(question.key)) ?? [...rows.values()].find((candidate) => candidate.copy === question.id);
  return row === undefined ? null : { keys: [row.id], rows: [row], entry: question.entry };
}

export function isLive(question, { registry, profile, scope, facts, capabilities }) {
  const binding = bindingOf(registry, question);
  if (binding === null) return false;
  if (question.profiles !== undefined && !question.profiles.includes(profile.id)) return false;
  if (question.scopes !== undefined && !question.scopes.includes(scope)) return false;
  if (question.fact !== undefined && facts?.[question.fact] !== true) return false;
  const have = new Set(capabilities);
  return [...(question.requires ?? []), ...binding.rows.flatMap((row) => row.requires)].every((name) => have.has(name));
}

export function optionOfValue(question, row, value) {
  if (question.builds === "choice") return reviewerChoiceOf(value);
  if (question.via === "naming") {
    try {
      return namingOptionOf(namingKind(row), value);
    } catch {
      return undefined;
    }
  }
  if (question.values !== undefined) return Object.entries(question.values).find(([, mapped]) => sameValue(mapped, value))?.[0];
  return question.options.some((option) => option.id === value) ? value : undefined;
}

export function valueOfOption(question, row, optionId) {
  if (question.values !== undefined && Object.hasOwn(question.values, optionId)) return structuredClone(question.values[optionId]);
  return optionId;
}

const effectiveOf = (question, binding, layers) => {
  const value = layered(layers, binding.rows[0]).value;
  return question.entry === undefined ? value : value?.[question.entry];
};

export function optionAmong(question, binding, layers) {
  if (binding.rows.length === 0) return undefined;
  if (question.via === "card") {
    const effective = Object.fromEntries(binding.rows.map((row) => [row.id, layered(layers, row).value]));
    const name = postureOf(effective);
    return Object.values(CARDS).find((card) => card.name === name)?.id ?? OWN_MIX_ID;
  }
  return optionOfValue(question, binding.rows[0], effectiveOf(question, binding, layers));
}

export function currentOption(question, state, inherited = false) {
  const binding = bindingOf(state.registry, question);
  if (binding === null) return defaultOption(question);
  const layers = inherited ? layersAbove(state.layers, state.scope) : state.layers;
  return optionAmong(question, binding, layers) ?? defaultOption(question);
}

export function conditionHolds(question, state, answered = new Map()) {
  const { after } = question;
  if (after === undefined || after.skipOn?.includes(state.profile.id)) return true;
  const given = answered.get(after.question);
  const chosen = given !== undefined && given !== state.copy.inheritId ? given : currentOption(state.copy.questions.get(after.question), state, given === state.copy.inheritId);
  return after.options !== undefined ? after.options.includes(chosen) : !after.not.includes(chosen);
}

export function displayOption(question, optionId) {
  const option = question.options.find((candidate) => candidate.id === optionId);
  return option === undefined ? undefined : (option.short ?? option.label);
}

export function displayValue(question, binding, layers) {
  const optionId = optionAmong(question, binding, layers);
  const shown = optionId === undefined ? undefined : displayOption(question, optionId);
  if (shown !== undefined) return shown;
  const value = effectiveOf(question, binding, layers);
  return typeof value === "string" ? value : JSON.stringify(value);
}

export function holdsBinding(layer, binding) {
  const set = layer?.set ?? {};
  return binding.keys.some((key) => Object.hasOwn(set, key) && (binding.entry === undefined || Object.hasOwn(set[key], binding.entry)));
}

function nearestHolder(higher, binding) {
  const holders = higher.filter((layer) => holdsBinding(layer, binding)).sort((left, right) => RANK[layerKind(right)] - RANK[layerKind(left)]);
  return holders.length === 0 ? null : layerKind(holders[0]);
}

const holderName = (kind, identity) => (kind === "global" ? "your defaults" : kind === "org" ? identity.owner : identity.repo);

export const overriddenHere = (binding, state) => holdsBinding(state.layers.find((layer) => layerKind(layer) === state.scope), binding);

function whenOf(after) {
  if (after === undefined) return {};
  return { when: { question: after.question, ...(after.options === undefined ? { not: after.not } : { options: after.options }) } };
}

const inputOf = (question, option) => (Object.hasOwn(question.takes ?? {}, option.id) ? { input: question.takes[option.id] } : {});

export function emitQuestion(question, state) {
  const binding = bindingOf(state.registry, question);
  const higher = layersAbove(state.layers, state.scope);
  const holder = nearestHolder(higher, binding);
  const options = question.options.map((option) => ({ id: option.id, text: option.label, detail: option.text, ...(option.default === true ? { default: true } : {}), ...inputOf(question, option) }));
  if (options[0]?.id === state.copy.inheritId && holder !== null) options[0] = { ...options[0], text: `Keep what ${holderName(holder, state.identity)} ${VERBS[holder]}: ${displayValue(question, binding, higher)}` };
  return { id: question.id, category: question.category, text: question.question, why: question.why, options, overridden: overriddenHere(binding, state), ...(question.text === true ? { input: "text" } : {}), ...whenOf(question.after) };
}

