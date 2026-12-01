import { identityFeed } from "../config/identity-feed.mjs";
import { overlapQuestions, overlapWrites } from "../harness-scan/question.mjs";
import { scanHarness } from "../harness-scan/scan.mjs";
import { loadTopics } from "../harness-scan/topics.mjs";
import { layerKind } from "../registry/resolve.mjs";
import { rowsOf } from "../registry/rows.mjs";
import { CATEGORIES } from "./categories.mjs";
import { bindingOf } from "./questions.mjs";

export const OVERLAP_PREFIX = "overlap.";
export const YOURS = "yours";
export const CALMER = "calmer";
const OPTION_IDS = Object.freeze([YOURS, CALMER]);
const EVERY_CATEGORY = Object.freeze(CATEGORIES.map((category) => category.id));

export const isOverlapId = (id) => typeof id === "string" && id.startsWith(OVERLAP_PREFIX);

const repoRootOf = (env) => (env.repoRoot !== undefined ? env.repoRoot : (identityFeed({ exec: env.exec, cwd: env.cwd })?.root ?? null));

export function harnessScanner(env) {
  let topics;
  let scanned;
  const topicsOnce = () => (topics ??= loadTopics());
  const scan = () => {
    if (scanned === undefined) {
      const repoRoot = repoRootOf(env);
      scanned = { roots: { account: env.account, repoRoot }, result: scanHarness({ account: env.account, repoRoot, skillFiles: env.skillFiles ?? [], topics: topicsOnce() }) };
    }
    return scanned;
  };
  return { topics: topicsOnce, scan };
}

function askable(state) {
  const rows = rowsOf(state.registry);
  const have = new Set(state.capabilities);
  return (topic) => {
    const row = topic.yields === null ? undefined : rows.get(topic.yields.key);
    return row !== undefined && row.layers.includes(state.scope) && row.requires.every((name) => have.has(name));
  };
}

export function askedOverlaps(state, selected = EVERY_CATEGORY) {
  const fits = askable(state);
  const topics = state.harness.topics().filter((topic) => fits(topic) && selected.includes(topic.category));
  if (topics.length === 0) return [];
  const { roots, result } = state.harness.scan();
  const here = state.layers.find((layer) => layerKind(layer) === state.scope);
  return overlapQuestions({ result, topics, selected, roots }).map((question) => ({ ...question, overridden: Object.hasOwn(here?.set ?? {}, question.key) }));
}

export function gateRegular(emitted, question, overlaps, state) {
  if (overlaps.length === 0 || question.parent !== undefined || emitted.when !== undefined) return emitted;
  const { keys } = bindingOf(state.registry, question);
  const gate = overlaps.find((overlap) => keys.includes(overlap.key));
  return gate === undefined ? emitted : { ...emitted, when: { question: gate.id, options: [CALMER] } };
}

export function takeOverlapAnswers(state, document, problems) {
  const answers = new Map();
  const entries = (Array.isArray(document?.answers) ? document.answers : []).filter((entry) => isOverlapId(entry?.question));
  if (entries.length === 0) return answers;
  const asked = new Set(askedOverlaps(state).map((question) => question.topic));
  for (const entry of entries) {
    const topic = entry.question.slice(OVERLAP_PREFIX.length);
    if (!asked.has(topic)) problems.push(`${entry.question} is not asked here`);
    else if (answers.has(topic)) problems.push(`${entry.question} is answered twice`);
    else if (!OPTION_IDS.includes(entry.option) || entry.text !== undefined) problems.push(`${entry.question}: ${JSON.stringify(entry.option ?? null)} is not an option id (use one of ${OPTION_IDS.join(", ")}; the ids stay English even when the text is translated)`);
    else answers.set(topic, entry.option);
  }
  return answers;
}

export function withOverlapWrites(state, answers, writes, answeredIds, problems) {
  if (answers.size === 0) return writes;
  const topics = state.harness.topics();
  const values = overlapWrites(topics, Object.fromEntries(answers));
  const merged = [...writes];
  for (const [topicId, option] of answers) {
    const { key } = topics.find((topic) => topic.id === topicId).yields;
    const regular = answeredIds.find((id) => bindingOf(state.registry, state.copy.questions.get(id)).keys.includes(key));
    if (regular === undefined) merged.push({ op: "set", key, value: values[key] });
    else if (option === YOURS) problems.push(`${OVERLAP_PREFIX}${topicId} and ${regular} both set ${key}`);
  }
  return merged;
}
