const ISSUE_NUMBER = /^[1-9]\d*$/;
const NO_CLAIM = Object.freeze({ lines: [] });

export async function claimTrackerIssue(kit, key) {
  if (!ISSUE_NUMBER.test(key) || typeof kit.claims?.claim !== "function") return NO_CLAIM;
  if ((kit.config?.("claim.mode") ?? "warn") === "none") return NO_CLAIM;
  const claimed = await kit.claims.claim(Number(key));
  if (claimed === null || claimed === undefined) return NO_CLAIM;
  return claimed.ok ? { lines: claimed.lines } : { refused: claimed.lines };
}
