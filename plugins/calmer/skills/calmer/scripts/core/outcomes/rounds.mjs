import { reviewDefaults } from "./defaults.mjs";
import { RED_RESULTS } from "./checks.mjs";
import { personMatches } from "./people.mjs";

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

const freeInfraRerun = (snapshot) => {
  const red = (snapshot.checks ?? []).filter((check) => check.state === "completed" && RED_RESULTS.includes(check.result));
  return red.length > 0 && red.every((check) => check.failureClass === "infra" && check.attempt === 1);
};

const ROUND_STATES = Object.freeze(["changes_requested", "commented"]);

function gateRoundHeads({ snapshot, counted, reviewers }) {
  const gates = counted.filter((outcome) => outcome.domain === "review" && outcome.kind === "bot" && outcome.state === "red_blocking").map((outcome) => reviewers?.[outcome.reviewer]);
  return (snapshot.reviews ?? []).filter((review) => ROUND_STATES.includes(review.state) && gates.some((gate) => personMatches(gate, review.author))).map((review) => review.sha);
}

export function budgetSpent({ snapshot, counted, caps, reviewers }) {
  const ciRed = counted.some((outcome) => outcome.domain === "ci" && outcome.state === "red_blocking" && outcome.reason === "ci_red");
  const reviewRed = counted.some((outcome) => outcome.domain === "review" && outcome.state === "red_blocking");
  const reviewHeads = [...(snapshot.history?.reviewRedHeads ?? []), ...gateRoundHeads({ snapshot, counted, reviewers })];
  if (ciRed && !freeInfraRerun(snapshot) && headsWith(snapshot.history?.ciRedHeads, snapshot.headSha, true) > caps.ci) return "round_cap_ci";
  if (reviewRed && headsWith(reviewHeads, snapshot.headSha, redReviewOnHead(snapshot)) > caps.review) return "round_cap_review";
  return null;
}
