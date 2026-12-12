import { coversPath } from "./path-prefix.mjs";
import { requirementBlocks } from "./spec-text.mjs";

const REFUSED_ALONE = new Set(["added", "removed", "renamed"]);
const REFUSED_BESIDE_MODIFIED = new Set(["removed", "renamed"]);

const isAmend = (id) => id.startsWith("amend-");

function ownersByCapability(changes) {
  const owners = new Map();
  for (const { id, capabilities } of changes.values()) {
    for (const capability of capabilities) owners.set(capability, [...(owners.get(capability) ?? []), id]);
  }
  return owners;
}

function sharedOwnerFindings(owners) {
  return [...owners]
    .filter(([, ids]) => ids.length > 1)
    .map(([capability, ids]) => `capability ${capability} is owned by both ${ids.join(" and ")}`);
}

function noOwnerFindings({ main, active, archived }, owners) {
  const firstSeen = new Map();
  const note = ({ capability, file }) => {
    if (!firstSeen.has(capability)) firstSeen.set(capability, file);
  };
  main.forEach(note);
  [...active, ...archived].forEach(({ deltas }) => deltas.forEach(note));
  return [...firstSeen]
    .filter(([capability]) => !owners.has(capability))
    .map(([capability, file]) => `capability ${capability} has no owner (first seen in ${file})`);
}

const holdsModifiedRequirement = (doc) =>
  doc.sections.some((section) => section.kind === "modified" && requirementBlocks(doc, section).blocks.length > 0);

function amendFindings(id, { file, doc }) {
  const refused = holdsModifiedRequirement(doc) ? REFUSED_BESIDE_MODIFIED : REFUSED_ALONE;
  return doc.sections
    .filter((section) => refused.has(section.kind))
    .map((section) => `${file}:${section.titleIndex + 1}: amend change ${id} must be MODIFIED-only, but has ## ${section.title}`);
}

function foreignDeltaFindings(id, deltas, owners) {
  return deltas.flatMap(({ capability }) => {
    const holders = owners.get(capability) ?? [];
    const foreign = holders.length > 0 && !holders.includes(id);
    return foreign ? [`change ${id} has a delta for capability ${capability}, which ${holders.join(" and ")} owns`] : [];
  });
}

function changeFindings({ id, deltas }, changes, owners) {
  const missing = changes.has(id) ? [] : [`change ${id} has no openspec/ownership/${id}.json`];
  const deltaFindings = isAmend(id)
    ? deltas.flatMap((delta) => amendFindings(id, delta))
    : foreignDeltaFindings(id, deltas, owners);
  return [...missing, ...deltaFindings];
}

export function ownershipFindings({ changes }, specs) {
  const owners = ownersByCapability(changes);
  return [
    ...sharedOwnerFindings(owners),
    ...noOwnerFindings(specs, owners),
    ...[...specs.active, ...specs.archived].flatMap((change) => changeFindings(change, changes, owners)),
  ];
}

export function generatedClaimFindings({ changes }, outputs) {
  return [...changes.values()].flatMap(({ id, prefixes }) =>
    prefixes.flatMap((prefix) => [...outputs]
      .filter(([output]) => coversPath(output, prefix))
      .map(([, generator]) => `${id} lists "${prefix}", which is an output of ${generator}`)));
}
