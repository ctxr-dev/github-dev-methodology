import { ciOutcomes } from "./outcomes/checks.mjs";
import { reviewDefaults } from "./outcomes/defaults.mjs";
import { implicitReviewers } from "./outcomes/people.mjs";
import { reviewerOutcome } from "./outcomes/reviewer.mjs";

export { MODES, SIGNAL_TABLE, STATES, mapSignal } from "./outcomes/table.mjs";
export { reviewDefaults } from "./outcomes/defaults.mjs";
export { effectiveSeverity, severityOf } from "./outcomes/severity.mjs";
export { renderReason, reasonSentences } from "./outcomes/copy.mjs";
export { evidenceLine } from "./outcomes/evidence.mjs";
export { overOneBusinessDay } from "./outcomes/waited.mjs";

const OUTPUT_FIELDS = Object.freeze(["reviewer", "kind", "state", "reason"]);

export const projectOutcome = (outcome) => Object.fromEntries(OUTPUT_FIELDS.map((key) => [key, outcome[key]]));

export function computeOutcomes({ snapshot, reviewers = {}, policy = {}, now, overrides = [] }) {
  const clock = typeof now === "number" ? now : Date.parse(now);
  const minutes = Number.isInteger(policy.timeout_min) && policy.timeout_min > 0 ? policy.timeout_min : reviewDefaults().timeout_min.check;
  const checks = ciOutcomes(snapshot, { now: clock, windowMs: minutes * 60000 });
  const entries = [...Object.entries(reviewers).map(([name, reviewer]) => ({ name, reviewer })), ...implicitReviewers(snapshot, reviewers)];
  const people = entries.map(({ name, reviewer }) => reviewerOutcome({ name, reviewer, snapshot, now: clock, policy, overrides })).filter((outcome) => outcome !== null);
  return [...checks, ...people];
}
