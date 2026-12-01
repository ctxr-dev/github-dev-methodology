const ISSUE_NUMBER = /^[1-9]\d*$/;
const NO_CLAIM = Object.freeze({ lines: [] });

const heldBy = (key, holders) => `#${key} is already assigned to ${holders.join(", ")}`;

export async function claimTrackerIssue(kit, key, { confirm = false } = {}) {
  if (!ISSUE_NUMBER.test(key) || typeof kit.claims?.claim !== "function") return NO_CLAIM;
  const mode = kit.config?.("claim.mode") ?? "warn";
  if (mode === "none") return NO_CLAIM;
  const claimed = await kit.claims.claim(Number(key), { stopIfHeld: mode === "stop" && !confirm });
  if (claimed === null || claimed === undefined) return NO_CLAIM;
  if (claimed.refused === "held") return { asks: [`${heldBy(key, claimed.holders)}: claim.mode is stop, so nothing was changed`, `ask the owner, then run calmer work ${key} --confirm`] };
  if (!claimed.ok) return { refused: claimed.lines };
  const holders = claimed.holders ?? [];
  const warning = holders.length > 0 ? [`warning: ${heldBy(key, holders)}; two agents could still clash`] : [];
  return { lines: [...claimed.lines, ...warning] };
}
