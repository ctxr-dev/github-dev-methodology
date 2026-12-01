const GROUPS = Object.freeze({ human: "userLogins", bot: "botLogins", team: "teamSlugs" });

export function planRerequests(snapshot, outcomes, policy) {
  const found = { userLogins: [], botLogins: [], teamSlugs: [] };
  for (const outcome of outcomes) if (outcome.state === "stale" && GROUPS[outcome.kind] !== undefined) found[GROUPS[outcome.kind]].push(outcome.reviewer);
  return found;
}

export const outcomesOf = () => [];
