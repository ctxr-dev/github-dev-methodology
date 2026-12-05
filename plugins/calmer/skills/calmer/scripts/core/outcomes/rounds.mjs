import { reviewDefaults } from "./defaults.mjs";

export const redHeadCount = (heads) => new Set(heads ?? []).size;

const whole = (value) => Number.isInteger(value) && value >= 1;

export function effectiveCaps(policy = {}, reviewers = {}) {
  const defaults = reviewDefaults().round_cap;
  const caps = { ci: whole(policy.round_cap?.ci) ? policy.round_cap.ci : defaults.ci, review: whole(policy.round_cap?.review) ? policy.round_cap.review : defaults.review };
  for (const reviewer of Object.values(reviewers)) {
    for (const key of ["ci", "review"]) if (whole(reviewer.rules?.round_cap?.[key])) caps[key] = Math.min(caps[key], reviewer.rules.round_cap[key]);
  }
  return caps;
}

const headsWith = (heads, headSha, red) => redHeadCount([...(heads ?? []), ...(red ? [headSha] : [])]);

const redReviewOnHead = (snapshot) => (snapshot.reviews ?? []).some((review) => review.state === "changes_requested" && review.sha === snapshot.headSha);

export function budgetSpent({ snapshot, counted, caps }) {
  const ciRed = counted.some((outcome) => outcome.domain === "ci" && outcome.state === "red_blocking" && outcome.reason === "ci_red");
  const reviewRed = counted.some((outcome) => outcome.domain === "review" && outcome.state === "red_blocking");
  if (ciRed && headsWith(snapshot.history?.ciRedHeads, snapshot.headSha, true) > caps.ci) return "round_cap_ci";
  if (reviewRed && headsWith(snapshot.history?.reviewRedHeads, snapshot.headSha, redReviewOnHead(snapshot)) > caps.review) return "round_cap_review";
  return null;
}
