import { requirementEntries } from "./spec-text.mjs";

const DEFINING_KINDS = new Set(["added", "renamed-to"]);

const place = ({ file, line }) => `${file}:${line}`;
const blockKey = ({ capability, name }) => `${capability}\u0000${name}`;

function entriesOf(specs) {
  return specs.flatMap(({ file, capability, doc }) => requirementEntries(doc).map((entry) => ({ ...entry, file, capability })));
}

function groupByName(entries) {
  const groups = new Map();
  for (const entry of entries) groups.set(entry.name, [...(groups.get(entry.name) ?? []), entry]);
  return groups;
}

function archivedDefinitionsNotInMain(archived, mainEntries) {
  const unclaimedMainBlocks = new Set(mainEntries.map(blockKey));
  const definitions = [];
  for (const entry of archived.flatMap(({ deltas }) => entriesOf(deltas))) {
    if (!DEFINING_KINDS.has(entry.kind)) continue;
    if (unclaimedMainBlocks.delete(blockKey(entry))) continue;
    definitions.push(entry);
  }
  return definitions;
}

function namedTwiceInActive(activeEntries) {
  return [...groupByName(activeEntries)]
    .filter(([, group]) => group.length > 1)
    .map(([name, group]) => `requirement "${name}" is named twice in the active changes: ${group.map(place).join(", ")}`);
}

function definedTwice(settled) {
  return [...groupByName(settled)]
    .filter(([, group]) => group.length > 1)
    .map(([name, group]) => `requirement "${name}" is defined twice: ${group.map(place).join(" and ")}`);
}

function addedWhereDefined(activeEntries, settled) {
  const settledByName = groupByName(settled);
  return activeEntries
    .filter((entry) => DEFINING_KINDS.has(entry.kind) && settledByName.has(entry.name))
    .map((entry) => {
      const defined = place(settledByName.get(entry.name)[0]);
      return `requirement "${entry.name}" is added at ${place(entry)}, where it is already defined at ${defined}`;
    });
}

export function nameFindings({ main, active, archived }) {
  const activeEntries = active.flatMap(({ deltas }) => entriesOf(deltas));
  const mainEntries = entriesOf(main);
  const settled = [...mainEntries, ...archivedDefinitionsNotInMain(archived, mainEntries)];
  return [...namedTwiceInActive(activeEntries), ...definedTwice(settled), ...addedWhereDefined(activeEntries, settled)];
}
