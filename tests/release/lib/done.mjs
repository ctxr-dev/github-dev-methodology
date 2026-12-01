import { readText, sectionOf } from "./files.mjs";

const RUNBOOK = "docs/dev/release.md";
const COUNTED = [{ heading: "## Rollbacks", count: 6 }, { heading: "## Definition of done", count: 18 }];
const OUT_OF_SCOPE = "## Not in v2.0.0";
const OUT_LISTS = ["### Never", "### Declined", "### Later"];
const OWNER_STEPS = "## Owner steps";
const NUMBERED = /^(\d+)\. /;
const BULLET = /^[-*] /;

function numberedProblems(lines, { heading, count }) {
  const numbers = (sectionOf(lines, heading) ?? []).map((line) => NUMBERED.exec(line)).filter((match) => match !== null).map((match) => Number(match[1]));
  if (numbers.length !== count) return [`${heading} must list ${count} numbered items, and it lists ${numbers.length}`];
  return numbers.every((number, index) => number === index + 1) ? [] : [`${heading} must number its items 1 to ${count} in order`];
}

function outOfScopeProblems(lines) {
  const scope = sectionOf(lines, OUT_OF_SCOPE);
  return OUT_LISTS.filter((list) => !(sectionOf(scope, list) ?? []).some((line) => BULLET.test(line)))
    .map((list) => `${list} under ${OUT_OF_SCOPE} must list at least one item`);
}

export function doneProblems(root) {
  const text = readText(root, RUNBOOK);
  if (text === null) return [`${RUNBOOK} is missing`];
  const lines = text.split("\n");
  const missing = [...COUNTED.map(({ heading }) => heading), OUT_OF_SCOPE, OWNER_STEPS].filter((heading) => sectionOf(lines, heading) === null);
  if (missing.length > 0) return missing.map((heading) => `${RUNBOOK} has no ${heading} section`);
  const owner = sectionOf(lines, OWNER_STEPS).some((line) => line.trim() !== "");
  return [
    ...COUNTED.flatMap((counted) => numberedProblems(lines, counted)),
    ...outOfScopeProblems(lines),
    ...(owner ? [] : [`${OWNER_STEPS} has no text`]),
  ];
}
