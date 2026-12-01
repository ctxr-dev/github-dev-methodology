import { describeProblems } from "../config/layers.mjs";
import { filterSessionText } from "../config/session-text.mjs";
import { answerFor } from "../naming/modes.mjs";
import { layered } from "../registry/resolve.mjs";
import { rowsOf, schemaOf } from "../registry/rows.mjs";
import { cardWrites } from "./cards.mjs";
import { isOverlapId, takeOverlapAnswers, withOverlapWrites } from "./overlap.mjs";
import { RULES_VIA, bindingOf, conditionHolds, isLive, namingKind, valueOfOption } from "./questions.mjs";

const LIST_SPLIT = /[\n,]/;
const LEAVE_ID = "leave";
export const ANSWERS_SHAPE = 'the answers must be {"answers":[{"question":"Q1.1","option":"flow"}]}';

function takeText(question, entry, typed, problems) {
  if (typeof entry.text !== "string" || entry.text.trim() === "" || entry.option !== undefined) problems.push(`${question.id} is a typed answer: send {"question":"${question.id}","text":"..."} and no option`);
  else typed.set(question.id, entry.text.trim());
}

function takeOption(question, entry, chosen, problems) {
  const ids = question.options.map((option) => option.id);
  if (typeof entry.option !== "string" || !ids.includes(entry.option) || entry.text !== undefined) problems.push(`${question.id}: ${JSON.stringify(entry.option ?? null)} is not an option id (use one of ${ids.join(", ")}; the ids stay English even when the text is translated)`);
  else chosen.set(question.id, entry.option);
}

function collect(state, document, problems) {
  const chosen = new Map();
  const typed = new Map();
  if (!Array.isArray(document?.answers)) {
    problems.push(ANSWERS_SHAPE);
    return { chosen, typed };
  }
  for (const entry of document.answers) {
    if (isOverlapId(entry?.question)) continue;
    const question = typeof entry?.question === "string" ? state.copy.questions.get(entry.question) : undefined;
    if (question === undefined) problems.push(`${entry?.question ?? "an answer"} is not a question`);
    else if (!isLive(question, state)) problems.push(`${question.id} is not asked here`);
    else if (chosen.has(question.id) || typed.has(question.id)) problems.push(`${question.id} is answered twice`);
    else if (question.text === true) takeText(question, entry, typed, problems);
    else takeOption(question, entry, chosen, problems);
  }
  return { chosen, typed };
}

function valueFor(question, row, optionId, child, text, state) {
  if (question.via === "naming") return answerFor(namingKind(row), optionId, text);
  if (child === undefined) return valueOfOption(question, row, optionId);
  if (child.append === true) return [...new Set([...layered(state.layers, row).value, text])];
  if (child.list === true) return text.split(LIST_SPLIT).map((part) => part.trim()).filter((part) => part !== "");
  return text;
}

function optionWrites(state, chosen, typed, problems, consumed) {
  const writes = [];
  for (const [id, optionId] of chosen) {
    const question = state.copy.questions.get(id);
    if (question.via === RULES_VIA) continue;
    const binding = bindingOf(state.registry, question);
    if (optionId === state.copy.inheritId) {
      if (question.via !== "card") writes.push(...binding.keys.map((key) => ({ op: "unset", key })));
    } else if (question.via === "card") {
      writes.push(...Object.entries(cardWrites(optionId)).map(([key, value]) => ({ op: "set", key, value })));
    } else {
      const childId = question.followUp?.[optionId];
      const child = childId === undefined ? undefined : state.copy.questions.get(childId);
      const sameKey = child !== undefined && bindingOf(state.registry, child)?.keys[0] === binding.keys[0];
      if (sameKey) consumed.add(childId);
      if (sameKey && !typed.has(childId)) problems.push(`${id}: the option ${optionId} needs the follow-up answer ${childId}`);
      else attempt(problems, id, () => writes.push({ op: "set", key: binding.keys[0], value: valueFor(question, binding.rows[0], optionId, sameKey ? child : undefined, typed.get(childId), state) }));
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

function typedWrites(state, chosen, typed, problems, consumed) {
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

export function planAnswers(state, document) {
  const problems = [];
  const { chosen, typed } = collect(state, document, problems);
  const overlaps = takeOverlapAnswers(state, document, problems);
  for (const id of [...chosen.keys(), ...typed.keys()]) {
    if (!conditionHolds(state.copy.questions.get(id), state, chosen)) problems.push(`${id} is not asked after the answers given`);
  }
  if (problems.length > 0) return { writes: [], problems, rules: null };
  const consumed = new Set();
  const regular = [...optionWrites(state, chosen, typed, problems, consumed), ...typedWrites(state, chosen, typed, problems, consumed)];
  const writes = withOverlapWrites(state, overlaps, regular, [...chosen.keys(), ...typed.keys()], problems);
  checkWrites(state, writes, problems);
  return problems.length > 0 ? { writes: [], problems, rules: null } : { writes, problems, rules: rulesAnswer(state, chosen) };
}
