export const SEED = "ghp_SEEDEDTOKENSEEDEDTOKENSEEDEDTOKEN1234";
export const MASKED = "ghp_****...(40)";

export function seededMasker(seed = SEED) {
  const calls = { mask: [], scan: [] };
  return {
    calls,
    mask(text) {
      calls.mask.push(text);
      return text.replaceAll(seed, MASKED);
    },
    scan(text) {
      calls.scan.push(text);
      return { hits: text.includes(seed) ? [{ rule: "seed", label: "seeded token" }] : [], complete: true };
    },
  };
}
