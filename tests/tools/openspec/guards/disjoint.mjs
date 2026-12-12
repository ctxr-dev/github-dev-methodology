import { settle } from "../lib/data-error.mjs";
import { loadGeneratedOutputs } from "../lib/generators.mjs";
import { loadOwnership } from "../lib/ownership.mjs";
import { ownerMergeFindings } from "../lib/owner-merge-paths.mjs";
import { generatedClaimFindings, ownershipFindings } from "../lib/ownership-rules.mjs";
import { overlapFindings } from "../lib/prefix-overlap.mjs";
import { nameFindings } from "../lib/requirement-names.mjs";
import { readSpecs } from "../lib/spec-inventory.mjs";

export const name = "disjoint";

export async function check({ root }) {
  const ownership = await settle(() => loadOwnership(root));
  const generated = await settle(() => loadGeneratedOutputs(root));
  const problems = [...ownership.problems, ...generated.problems];
  if (problems.length > 0) return problems;
  const specs = readSpecs(root);
  return [
    ...ownershipFindings(ownership.value, specs),
    ...nameFindings(specs),
    ...overlapFindings(ownership.value),
    ...generatedClaimFindings(ownership.value, generated.value),
    ...ownerMergeFindings(root, ownership.value.lists),
  ];
}
