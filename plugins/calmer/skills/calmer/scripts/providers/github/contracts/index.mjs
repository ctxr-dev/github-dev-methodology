import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadRows, loadSignatures } from "../../../core/drift/contracts.mjs";
import { guardPatterns } from "../guard/index.mjs";
import { createProbes } from "./probes.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = join(HERE, "..", "..", "..", "..");

export const githubRows = () => loadRows(HERE);

export const knownMutations = () => guardPatterns().filter((row) => row.form === "graphql").map((row) => row.name);

export function githubDriftMembers({ transport, skillDir = SKILL_DIR }) {
  const rows = githubRows();
  const signatures = loadSignatures(join(skillDir, "assets", "contracts"));
  return Object.freeze({
    contracts: () => rows,
    probes: () => createProbes({ rows, transport, skillDir, signatures, known: knownMutations() }),
  });
}
