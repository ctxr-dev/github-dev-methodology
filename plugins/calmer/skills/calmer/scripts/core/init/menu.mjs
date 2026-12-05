import { usageError } from "../config/layers.mjs";
import { layerKind, layered } from "../registry/resolve.mjs";
import { EXIT } from "../output.mjs";
import { liveCategories } from "./categories.mjs";
import { askedOverlaps, gateRegular } from "./overlap.mjs";
import { lockNotes } from "./lock-notes.mjs";
import { pages } from "./pages.mjs";
import { RANK, bindingOf, displayValue, emitQuestion, holdsBinding, isLive, overriddenHere } from "./questions.mjs";
import { suggestionNotes } from "./reviewer-suggest.mjs";
import { placeLine } from "./state.mjs";

const PLACE_NAMES = Object.freeze({ global: "your defaults", org: "organization", repo: "project" });
export const KEEP_IGNORED = "Keep everything as is was ignored because categories were chosen as well.";

export const liveQuestions = (state) => [...state.copy.questions.values()].filter((question) => isLive(question, state));

export function listedCategories(state) {
  const asked = new Set(liveQuestions(state).map((question) => question.category));
  return liveCategories(state.registry, state.capabilities).filter((category) => asked.has(category.id));
}

function markOf(bindings, state) {
  if (bindings.some((binding) => overriddenHere(binding, state))) return "overridden here";
  const holders = state.layers.filter((layer) => RANK[layerKind(layer)] < RANK[state.scope] && bindings.some((binding) => holdsBinding(layer, binding)));
  holders.sort((left, right) => RANK[layerKind(right)] - RANK[layerKind(left)]);
  return holders.length === 0 ? "inherited from Calmer's defaults" : `inherited from ${PLACE_NAMES[layerKind(holders[0])]}`;
}

function summary(category, state) {
  const questions = liveQuestions(state).filter((question) => question.category === category.id && question.text !== true);
  const bindings = questions.map((question) => bindingOf(state.registry, question));
  const first = questions.find((question) => question.options.length > 0 && bindingOf(state.registry, question).keys.length > 0);
  const value = first === undefined ? "" : displayValue(first, bindingOf(state.registry, first), state.layers);
  return { id: category.id, title: category.title, mark: markOf(bindings, state), value, overridden: bindings.some((binding) => overriddenHere(binding, state)) };
}

export function menuResult(state, limit) {
  const listed = listedCategories(state);
  const categories = listed.map((category) => summary(category, state));
  const place = placeLine(state);
  const lines = [state.copy.menu.texts.INTRO, place, ...categories.map((entry, index) => `${index + 1}. ${entry.title} (${entry.mark}): ${entry.value}`), "Choose none to keep everything as is."];
  return { exit: EXIT.ok, lines, data: { layer: state.scope, place, categories, pages: pages(listed, { limit }) } };
}

function questionLines(question, notes) {
  const before = notes.filter((note) => note.before === question.id).map((note) => note.text);
  const header = `${question.id} ${question.text}`;
  if (question.options.length === 0) return [...before, header, "  (a typed answer)"];
  return [...before, header, ...question.options.map((option, index) => `  ${index + 1}. ${option.text}`)];
}

export function questionsResult(state, categoriesArg) {
  const requested = categoriesArg.split(",").map((entry) => entry.trim()).filter((entry) => entry !== "");
  const ids = requested.filter((id) => id !== "keep");
  const listed = new Set(listedCategories(state).map((category) => category.id));
  const unknown = ids.filter((id) => !listed.has(id));
  if (unknown.length > 0) throw usageError(`not a category here: ${unknown.join(", ")} (use ${[...listed].join(", ")})`);
  const overlaps = ids.length === 0 ? [] : askedOverlaps(state, ids);
  const regular = liveQuestions(state).filter((question) => ids.includes(question.category)).map((question) => gateRegular(emitQuestion(question, state), question, overlaps, state));
  const questions = [...overlaps, ...regular];
  const warnings = requested.includes("keep") && ids.length > 0 ? [KEEP_IGNORED] : [];
  const notes = [...lockNotes(state, questions), ...suggestionNotes(state, questions)];
  return { exit: EXIT.ok, lines: [...warnings, ...questions.flatMap((question) => questionLines(question, notes))], warnings, data: { questions, notes } };
}

export const effectiveValue = (state, row) => layered(state.layers, row).value;
