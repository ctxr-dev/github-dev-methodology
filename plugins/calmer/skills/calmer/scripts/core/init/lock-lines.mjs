import { layered } from "../registry/resolve.mjs";
import { rowsOf } from "../registry/rows.mjs";
import { LOCK_KEYS, lockSentence } from "./cards.mjs";

export const CLOSED_ANSWERS = Object.freeze(["ask", "never"]);

export function lockAnswers({ registry, layers }) {
  const rows = rowsOf(registry);
  return Object.fromEntries(LOCK_KEYS.map((key) => [key, rows.has(key) ? layered(layers, rows.get(key)).value : "ask"]));
}

export const lockLine = (input) => lockSentence(lockAnswers(input));
