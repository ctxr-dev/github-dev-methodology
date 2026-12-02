import { REVIEW_REASONS } from "../ports.mjs";
import { reasonSentences } from "../outcomes/copy.mjs";

export function outcomeCopyCheck() {
  const sentences = reasonSentences();
  const missing = REVIEW_REASONS.filter((reason) => typeof sentences[reason] !== "string" || sentences[reason] === "");
  if (missing.length > 0) return { id: "outcome-copy", level: "fail", message: "no sentence for " + missing.join(", ") };
  return { id: "outcome-copy", level: "ok", message: REVIEW_REASONS.length + " reasons have a sentence" };
}

export function doctorChecks(ports) {
  if (ports.home === null) return [];
  return [outcomeCopyCheck()];
}
