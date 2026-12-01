const BOT_KINDS = Object.freeze(["bot", "app"]);

export function personMatches(reviewer, person) {
  if (!reviewer?.id || !person?.id || reviewer.id !== person.id) return false;
  if (reviewer.kind === "human") return person.kind === "human";
  if (reviewer.kind === "bot") return BOT_KINDS.includes(person.kind);
  return reviewer.kind === "team";
}

export const hasWriteAccess = (person) => person?.association === "owner" || person?.writeAccess === true;

export const permissionUnreadable = (person) => (person?.association === "member" || person?.association === "collaborator") && typeof person.writeAccess !== "boolean";

export function implicitReviewers(snapshot, reviewers) {
  const configured = Object.values(reviewers);
  const found = new Map();
  const people = [...(snapshot.reviews ?? []).map((review) => review.author), ...(snapshot.threads ?? []).map((thread) => thread.author)];
  for (const person of people) {
    if (person?.kind !== "human" || person.id === snapshot.author?.id || found.has(person.id)) continue;
    if (!hasWriteAccess(person) && !permissionUnreadable(person)) continue;
    if (configured.some((reviewer) => personMatches(reviewer, person))) continue;
    found.set(person.id, { name: person.login, reviewer: { kind: "human", who: person.login, id: person.id, when: "always", rules: {} } });
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}
