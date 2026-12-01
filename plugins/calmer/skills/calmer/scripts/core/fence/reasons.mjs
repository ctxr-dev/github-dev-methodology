import { assertFixedTexts } from "../launcher-contract.mjs";

export const FENCE_RULES = Object.freeze({ main: "fence-main-checkout", session: "fence-other-session" });

export const FENCE_REASONS = Object.freeze({
  main: `${FENCE_RULES.main}: This is blocked: the main checkout stays untouched while Calmer leases are live. Work in your own worktree: run \`calmer work\`.`,
  session: `${FENCE_RULES.session}: This is blocked: another session holds this worktree: run \`calmer adopt\`.`,
});

assertFixedTexts(FENCE_REASONS);
