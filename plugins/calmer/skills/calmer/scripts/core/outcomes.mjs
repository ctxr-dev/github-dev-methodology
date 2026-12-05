import { ciOutcomes } from "./outcomes/checks.mjs";
import { reviewDefaults } from "./outcomes/defaults.mjs";
import { minutesFor } from "./outcomes/minutes.mjs";
import { implicitReviewers } from "./outcomes/people.mjs";
import { reviewerOutcome } from "./outcomes/reviewer.mjs";

export { MODES, SIGNAL_TABLE, STATES, mapSignal } from "./outcomes/table.mjs";
export { reviewDefaults } from "./outcomes/defaults.mjs";
export { renderReason, reasonSentences } from "./outcomes/copy.mjs";

const OUTPUT_FIELDS = Object.freeze(["reviewer", "kind", "state", "reason"]);

export const projectOutcome = (outcome) => Object.fromEntries(OUTPUT_FIELDS.map((key) => [key, outcome[key]]));

export function computeOutcomes({ snapshot, reviewers = {}, policy = {}, now, overrides = [] }) {
  const clock = typeof now === "number" ? now : Date.parse(now);
  const minutes = minutesFor(policy.timeout_min, "check") ?? reviewDefaults().timeout_min.check;
  const checks = ciOutcomes(snapshot, { now: clock, windowMs: minutes * 60000 });
  const entries = [...Object.entries(reviewers).map(([name, reviewer]) => ({ name, reviewer })), ...implicitReviewers(snapshot, reviewers)];
  const people = entries.map(({ name, reviewer }) => reviewerOutcome({ name, reviewer, snapshot, now: clock, policy, overrides })).filter((outcome) => outcome !== null);
  return [...checks, ...people];
}
