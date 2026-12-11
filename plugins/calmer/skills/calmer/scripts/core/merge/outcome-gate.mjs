import { attention } from "../attention.mjs";
import { renderReason } from "../outcomes.mjs";

const OPEN_STATES = Object.freeze(["red_blocking", "stale", "timed_out", "unavailable", "pending"]);

const stamp = (iso) => (typeof iso === "string" && iso.length >= 16 ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : "an unknown time");

const names = (outcomes, matches) => [...new Set(outcomes.filter(matches).map((outcome) => outcome.reviewer))].join(", ");

function reasonOf(found) {
  const decided = names(found.outcomes, (outcome) => outcome.reason === found.reason);
  const who = decided === "" ? names(found.outcomes, (outcome) => OPEN_STATES.includes(outcome.state)) : decided;
  return renderReason(found.reason, { who, time: stamp(found.since), position: found.position ?? "unknown" }) ?? found.reason;
}

export function outcomeGate({ snapshot, inputs, ref, lease, now }) {
  const found = attention({ snapshot, reviewers: inputs.reviewers, policy: inputs.policyFor(ref.id), authority: inputs.authority, lease, now });
  const shown = found.outcomes.filter((outcome) => outcome.state !== "green");
  const lines = shown.length === 0 ? [] : [`outcomes: ${shown.map((outcome) => `${outcome.reviewer} ${outcome.reason ?? outcome.state}`).join(", ")}`];
  return { ready: found.verdict === "ready", verdict: found.verdict, lines, reasons: found.verdict === "ready" ? [] : [reasonOf(found)] };
}
