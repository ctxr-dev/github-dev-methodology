export const FIX_LIMITS = Object.freeze({ lines: 400, files: 20 });
export const FIX_KINDS = Object.freeze(["defect", "drift"]);
export const TEST_KINDS = Object.freeze(["fixture", "docs"]);

const tooBig = (diff) => diff !== null && (diff.lines > FIX_LIMITS.lines || diff.files > FIX_LIMITS.files);

export function decideOutcome({ kind, test, diff = null, pullsOpen }) {
  const reasons = [];
  if (!FIX_KINDS.includes(kind)) reasons.push("kind");
  if (!TEST_KINDS.includes(test)) reasons.push("test");
  if (tooBig(diff)) reasons.push("size");
  if (pullsOpen !== true) reasons.push("policy");
  return { mode: reasons.length === 0 ? "fix" : "issue", reasons };
}
