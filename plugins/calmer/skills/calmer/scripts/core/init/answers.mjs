import { describeProblems } from "../config/layers.mjs";
import { filterSessionText } from "../config/session-text.mjs";
import { answerFor } from "../naming/modes.mjs";
import { layered } from "../registry/resolve.mjs";
import { rowsOf, schemaOf } from "../registry/rows.mjs";
import { amountOf, optionIdOf, takesNumber, textOf } from "./answer-entry.mjs";
import { cardWrites } from "./cards.mjs";
import { inheritWrites, setWrite } from "./entry-writes.mjs";
import { isOverlapId, takeOverlapAnswers, withOverlapWrites } from "./overlap.mjs";
import { RULES_VIA, bindingOf, conditionHolds, isLive, layersAbove, namingKind, valueOfOption } from "./questions.mjs";
import { planReviewers } from "./reviewer-map.mjs";

const LIST_SPLIT = /[\n,]/;
const LEAVE_ID = "leave";
export const ANSWERS_SHAPE = 'the answers must be {"answers":[{"question":"Q1.1","option":"flow"}]}';

function takeText(question, entry, typed, problems) {
  const text = textOf(question, entry, problems);
  if (text !== undefined) typed.set(question.id, text);
}

function takeOption(question, entry, chosen, problems) {
  const option = optionIdOf(question, entry, problems);
  if (option !== undefined) chosen.set(question.id, option);
}

function takeAmount(question, entry, { chosen, amounts }, problems) {
  const amount = amountOf(question, entry, problems);
  if (amount === undefined) return;
  chosen.set(question.id, entry.option);
  amounts.set(question.id, amount);
}

function collect(state, document, problems) {
  const taken = { chosen: new Map(), typed: new Map(), amounts: new Map(), built: [] };
  if (!Array.isArray(document?.answers)) {
    problems.push(ANSWERS_SHAPE);
    return taken;
  }
  for (const entry of document.answers) {
    if (isOverlapId(entry?.question)) continue;
    const question = typeof entry?.question === "string" ? state.copy.questions.get(entry.question) : undefined;
    if (question === undefined) problems.push(`${entry?.question ?? "an answer"} is not a question`);
    else if (!isLive(question, state)) problems.push(`${question.id} is not asked here`);
    else if (question.builds !== undefined) taken.built.push({ question, entry });
    else if (taken.chosen.has(question.id) || taken.typed.has(question.id)) problems.push(`${question.id} is answered twice`);
    else if (question.text === true) takeText(question, entry, taken.typed, problems);
    else if (takesNumber(question, entry.option)) takeAmount(question, entry, taken, problems);
    else takeOption(question, entry, taken.chosen, problems);
  }
  return taken;
}

function valueFor(question, row, optionId, child, text, state) {
  if (question.via === "naming") return answerFor(namingKind(row), optionId, text);
  if (child === undefined) return valueOfOption(question, row, optionId);
  if (child.append === true) return [...new Set([...layered(state.layers, row).value, text])];
  if (child.list === true) return text.split(LIST_SPLIT).map((part) => part.trim()).filter((part) => part !== "");
  return text;
}

function optionWrites(state, { chosen, typed, amounts }, problems, consumed) {
  const writes = [];
  for (const [id, optionId] of chosen) {
    const question = state.copy.questions.get(id);
    if (question.via === RULES_VIA) continue;
    const binding = bindingOf(state.registry, question);
    if (optionId === state.copy.inheritId) {
      if (question.via !== "card") writes.push(...inheritWrites(state, question, binding));
    } else if (question.via === "card") {
      writes.push(...Object.entries(cardWrites(optionId)).map(([key, value]) => ({ op: "set", key, value })));
    } else {
      const childId = question.followUp?.[optionId];
      const child = childId === undefined ? undefined : state.copy.questions.get(childId);
      const sameKey = child !== undefined && bindingOf(state.registry, child)?.keys[0] === binding.keys[0];
      if (sameKey) consumed.add(childId);
      if (sameKey && !typed.has(childId)) problems.push(`${id}: the option ${optionId} needs the follow-up answer ${childId}`);
      else attempt(problems, id, () => writes.push(setWrite(state, question, binding, amounts.has(id) ? amounts.get(id) : valueFor(question, binding.rows[0], optionId, sameKey ? child : undefined, typed.get(childId), state))));
    }
  }
  return writes;
}

function attempt(problems, id, step) {
  try {
    step();
  } catch (error) {
    problems.push(`${id}: ${error.message}`);
  }
}

function typedWrites(state, { chosen, typed }, problems, consumed) {
  const writes = [];
  for (const [id, text] of typed) {
    if (consumed.has(id)) continue;
    const question = state.copy.questions.get(id);
    const binding = bindingOf(state.registry, question);
    const parent = state.copy.questions.get(question.parent);
    const trigger = Object.entries(parent?.followUp ?? {}).find(([, childId]) => childId === id)?.[0];
    const sameKey = parent !== undefined && bindingOf(state.registry, parent)?.keys[0] === binding.keys[0];
    if (parent !== undefined && chosen.has(parent.id) && chosen.get(parent.id) !== trigger) problems.push(`${id} is only asked after ${parent.id} is "${trigger}"`);
    else if (sameKey) attempt(problems, id, () => writes.push({ op: "set", key: binding.keys[0], value: valueFor(parent, binding.rows[0], trigger, question, text, state) }));
    else writes.push({ op: "set", key: binding.keys[0], value: binding.rows[0].sessionContext === true ? filterSessionText(text) : text });
  }
  return writes;
}

function checkWrites(state, writes, problems) {
  const rows = rowsOf(state.registry);
  for (const write of writes) {
    const row = rows.get(write.key);
    if (!row.layers.includes(state.scope)) problems.push(`the key ${write.key} may live only on ${row.layers.join(", ")}, not on ${state.scope}`);
    else if (write.op === "set") {
      const issues = schemaOf(row.type)(write.value);
      if (issues.length > 0) problems.push(describeProblems(row, write.key, issues));
    }
  }
}

function rulesAnswer(state, chosen) {
  const question = [...state.copy.questions.values()].find((candidate) => candidate.via === RULES_VIA);
  const option = question === undefined ? undefined : chosen.get(question.id);
  return option === undefined ? null : option !== LEAVE_ID;
}

function reviewerWrites(state, built, problems) {
  if (built.length === 0) return { writes: [], lookups: [] };
  const binding = bindingOf(state.registry, built[0].question);
  const inherited = Object.keys(layered(layersAbove(state.layers, state.scope), binding.rows[0]).value);
  return planReviewers({ questions: state.copy.questions, key: binding.keys[0], inherited, items: built, inheritId: state.copy.inheritId }, problems);
}

export function planAnswers(state, document) {
  const problems = [];
  const taken = collect(state, document, problems);
  const { chosen, typed, built } = taken;
  const overlaps = takeOverlapAnswers(state, document, problems);
  const answered = [...new Set([...chosen.keys(), ...typed.keys(), ...built.map(({ question }) => question.id)])];
  for (const id of answered) {
    if (!conditionHolds(state.copy.questions.get(id), state, chosen)) problems.push(`${id} is not asked after the answers given`);
  }
  if (problems.length > 0) return { writes: [], problems, rules: null, lookups: [] };
  const consumed = new Set();
  const reviewers = reviewerWrites(state, built, problems);
  const regular = [...optionWrites(state, taken, problems, consumed), ...typedWrites(state, taken, problems, consumed), ...reviewers.writes];
  const writes = withOverlapWrites(state, overlaps, regular, answered, problems);
  checkWrites(state, writes, problems);
  return problems.length > 0 ? { writes: [], problems, rules: null, lookups: [] } : { writes, problems, rules: rulesAnswer(state, chosen), lookups: reviewers.lookups };
}
