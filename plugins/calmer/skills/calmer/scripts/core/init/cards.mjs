export const LOCK_KEYS = Object.freeze(["permissions.commit", "permissions.push", "permissions.pr", "permissions.merge", "permissions.auto_merge"]);
export const OWN_MIX = "Your own mix";
const LABELS = Object.freeze(["Commit", "push", "pull request steps", "merge", "auto-merge"]);

export const CARDS = Object.freeze({
  careful: Object.freeze({ id: "careful", name: "Careful team", answers: Object.freeze(["ask", "ask", "ask", "ask", "ask"]) }),
  balanced: Object.freeze({ id: "balanced", name: "Balanced", answers: Object.freeze(["scoped", "scoped", "ask", "ask", "ask"]) }),
  solo: Object.freeze({ id: "solo", name: "Solo autopilot", answers: Object.freeze(["scoped", "scoped", "scoped", "scoped", "scoped"]) }),
});

export function cardWrites(optionId) {
  const card = CARDS[optionId];
  return card === undefined ? {} : Object.fromEntries(LOCK_KEYS.map((key, index) => [key, card.answers[index]]));
}

export function postureOf(effective) {
  const answers = LOCK_KEYS.map((key) => effective?.[key]);
  const found = Object.values(CARDS).find((card) => card.answers.every((answer, index) => answer === answers[index]));
  return found === undefined ? null : found.name;
}

const shown = (answer) => (answer === "ask" || answer === "never" ? answer : answer === "scoped" ? "NARROW CASES ONLY" : String(answer).toUpperCase());

export function lockSentence(effective) {
  const parts = LOCK_KEYS.map((key, index) => `${LABELS[index]} ${shown(effective?.[key])}`);
  return `What agents may do on their own: ${postureOf(effective) ?? OWN_MIX}. ${parts.join(", ")}.`;
}
