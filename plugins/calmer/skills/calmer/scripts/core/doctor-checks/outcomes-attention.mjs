import { REVIEW_REASONS } from "../ports.mjs";
import { reasonSentences } from "../outcomes/copy.mjs";

export function reviewerChecks({ reviewers = {} } = {}) {
  return Object.entries(reviewers).map(([name, reviewer]) => {
    const id = "review." + name;
    if (typeof reviewer?.id !== "string" || reviewer.id === "") return { id, level: "fail", message: name + " has no id, so Calmer cannot match it; run calmer init and answer the review question again to look it up" };
    return { id, level: "ok", message: name + " is matched by its id" };
  });
}

export function outcomeCopyCheck() {
  const sentences = reasonSentences();
  const missing = REVIEW_REASONS.filter((reason) => typeof sentences[reason] !== "string" || sentences[reason] === "");
  if (missing.length > 0) return { id: "outcome-copy", level: "fail", message: "no sentence for " + missing.join(", ") };
  return { id: "outcome-copy", level: "ok", message: REVIEW_REASONS.length + " reasons have a sentence" };
}
