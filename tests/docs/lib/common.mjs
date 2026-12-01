import { flat } from "./files.mjs";
import { holds, preview } from "./limits.mjs";

export const say = (text, phrases, label) => phrases.filter((phrase) => !holds(text, phrase)).map((phrase) => `${label} does not say: ${preview(phrase)}`);

export function orderProblems(text, markers, label) {
  const lowered = flat(text).toLowerCase();
  const at = markers.map((marker) => lowered.indexOf(flat(marker).toLowerCase()));
  const absent = markers.filter((_, index) => at[index] === -1).map((marker) => `${label} does not mention ${marker}`);
  if (absent.length > 0) return absent;
  return at.every((position, index) => index === 0 || position > at[index - 1]) ? [] : [`${label} puts the steps in the wrong order; the order is ${markers.join(", then ")}`];
}
