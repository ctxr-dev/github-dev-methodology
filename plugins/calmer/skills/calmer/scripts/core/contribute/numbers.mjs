const COUNTED = "(?:tests?|specs?|checks?|assertions?|cases?|scenarios?)";
const RESULT = "(?:passed|passing|failed|failing)";
const NUMBER = "\\d+(?:\\s+of\\s+\\d+)?";
const FREE_STANDING = "(?<![\\p{L}\\p{N}_.])";
const WORD_END = "(?![\\p{L}\\p{N}])";
const CLAIMS = Object.freeze([
  new RegExp(`${FREE_STANDING}${NUMBER}(?:\\s+[\\p{L}-]+)?\\s+${COUNTED}${WORD_END}`, "giu"),
  new RegExp(`${FREE_STANDING}${NUMBER}\\s+${RESULT}${WORD_END}`, "giu"),
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${COUNTED}|${RESULT})\\s*[:=]\\s*${NUMBER}(?![\\p{L}\\p{N}_.])`, "giu"),
]);

const withoutLeadingZeros = (digits) => digits.replace(/^0+(?=\d)/, "");

export function strayCounts({ text, keys, allowed }) {
  const known = new Set(allowed.flatMap((line) => String(line ?? "").match(/\d+/g) ?? []).map(withoutLeadingZeros));
  const stray = new Set();
  for (const key of keys) {
    const value = typeof text[key] === "string" ? text[key] : "";
    for (const claim of CLAIMS) {
      for (const [phrase] of value.matchAll(claim)) {
        for (const digits of phrase.match(/\d+/g).map(withoutLeadingZeros)) if (!known.has(digits)) stray.add(digits);
      }
    }
  }
  return [...stray];
}
