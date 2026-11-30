import { readFileSync } from "node:fs";
import { join } from "node:path";
import { listChanges, specFiles } from "./changes.mjs";
import { repoPath } from "./path-prefix.mjs";
import { parseSpecText } from "./spec-text.mjs";

function readSpecsIn(root, dir) {
  return specFiles(dir).map(({ capability, file }) => ({
    capability,
    file: repoPath(root, file),
    doc: parseSpecText(readFileSync(file, "utf8")),
  }));
}

export function readSpecs(root) {
  const { active, archived } = listChanges(root);
  const withDeltas = ({ id, dir }) => ({ id, deltas: readSpecsIn(root, join(dir, "specs")) });
  return {
    main: readSpecsIn(root, join(root, "openspec", "specs")),
    active: active.map(withDeltas),
    archived: archived.map(withDeltas),
  };
}
