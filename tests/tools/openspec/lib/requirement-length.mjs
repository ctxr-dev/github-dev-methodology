import { blocksOfKinds } from "./spec-text.mjs";

export const REQUIREMENT_LIMIT = 500;

const DECISIONS_LINE = /^\s*\*\*Decisions\*\*:/;

const textLength = (doc, block) => doc.lines
  .slice(block.headerIndex + 1, block.textEnd)
  .filter((line, index) => doc.fenced[block.headerIndex + 1 + index] || !DECISIONS_LINE.test(line))
  .join("\n")
  .trim().length;

function lengthFindingsIn(spec, kinds) {
  return blocksOfKinds(spec.doc, kinds).flatMap(({ block }) => {
    const length = textLength(spec.doc, block);
    if (length <= REQUIREMENT_LIMIT) return [];
    return [`${spec.file}:${block.headerIndex + 1}: requirement "${block.name}" is ${length} characters without its **Decisions** line; the limit is ${REQUIREMENT_LIMIT}`];
  });
}

export function requirementLengthFindings({ main, active }) {
  return [
    ...main.flatMap((spec) => lengthFindingsIn(spec, ["requirements"])),
    ...active.flatMap(({ deltas }) => deltas.flatMap((spec) => lengthFindingsIn(spec, ["added", "modified"]))),
  ];
}
