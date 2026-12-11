import { approvedQuotes } from "./approved.mjs";
import { FIXTURES, flat, readJson, readText } from "./files.mjs";
import { firstParagraph, sectionOf, sentences } from "./text.mjs";

const LIMIT_ASSET = "plugins/calmer/skills/calmer/assets/drift-copy/limit.json";

const normal = (text) => flat(text).toLowerCase().replace(/\.+$/, "");

export const holds = (haystack, needle) => normal(haystack).includes(normal(needle));

export const preview = (text) => flat(text).slice(0, 80);

export const loadLimitList = (root) => readJson(root, `${FIXTURES}/limits.json`);

function needlesOf(root, entry) {
  const lead = entry.lead ?? "";
  const quotes = entry.approved === undefined ? [] : approvedQuotes(root, entry.approved, entry.quotes);
  return [...quotes.map((quote) => (lead !== "" && quote.startsWith(lead) ? quote.slice(lead.length) : quote)), ...(entry.phrases ?? [])];
}

export function limitProblems(readme, root, list = loadLimitList(root)) {
  const section = sectionOf(readme, list.section);
  if (section === null) return [`the README has no section "${list.section}"`];
  const opening = firstParagraph(section);
  const problems = list.opening.filter((phrase) => !holds(opening, phrase)).map((phrase) => `the opening of "${list.section}" does not say: ${phrase}`);
  for (const entry of list.limits) {
    for (const needle of needlesOf(root, entry)) if (!holds(section, needle)) problems.push(`the README does not state the limit ${entry.id}: ${preview(needle)}`);
  }
  return problems;
}

export function sentenceProblems(text, root, ids, list = loadLimitList(root)) {
  return list.approvedSentences
    .filter((entry) => ids.includes(entry.id))
    .flatMap((entry) => needlesOf(root, entry).filter((needle) => !holds(text, needle)).map((needle) => `the text does not carry the approved sentence ${entry.id}: ${preview(needle)}`));
}

export function falseClaimProblems(text, root, list = loadLimitList(root)) {
  return list.falseClaims.flatMap((claim) => {
    const pattern = new RegExp(claim.pattern, "i");
    const excuse = claim.unless === undefined ? null : new RegExp(claim.unless, "i");
    return sentences(text).filter((sentence) => pattern.test(sentence) && !excuse?.test(sentence)).map((sentence) => `says something false (${claim.id}): ${preview(sentence)}`);
  });
}

export function driftLimitProblems(readme, root) {
  const { limit } = JSON.parse(readText(root, LIMIT_ASSET));
  return holds(readme, limit) ? [] : [`the README does not carry the stated limit of ${LIMIT_ASSET}: ${preview(limit)}`];
}
