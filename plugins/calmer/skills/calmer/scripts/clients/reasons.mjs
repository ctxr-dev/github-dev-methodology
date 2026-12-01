import { assertFixedTexts } from "../core/launcher-contract.mjs";

export const REASONS = Object.freeze({
  tooLarge: "Calmer could not check this call: it is too large to check.",
  tooSlow: "Calmer could not check this call in time: it is too slow to check.",
  probe: "Calmer denied calmer probe as designed: it exists only to prove that this client obeys a deny.",
});

assertFixedTexts(REASONS);
