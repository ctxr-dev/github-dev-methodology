import { layered, resolveGlobalOnly } from "../registry/resolve.mjs";
import { rowsOf } from "../registry/rows.mjs";
import { LOCK_KEYS, lockSentence } from "./cards.mjs";

export const CLOSED_ANSWERS = Object.freeze(["ask", "never"]);

export function lockAnswers({ registry, layers }) {
  const rows = rowsOf(registry);
  return Object.fromEntries(LOCK_KEYS.map((key) => [key, rows.has(key) ? layered(layers, rows.get(key)).value : "ask"]));
}

export const lockLine = (input) => lockSentence(lockAnswers(input));

const HOOK_ANSWERS = Object.freeze(["ask", "scoped", "never"]);
const NOT_ENFORCED_WITHOUT_SETUP = "permissions.commit";

export function enforcedLockAnswers({ registry, layers }) {
  const global = layers.find((layer) => layer.scope === "global");
  const answers = {};
  for (const key of LOCK_KEYS.filter((lock) => lock !== NOT_ENFORCED_WITHOUT_SETUP)) {
    const found = resolveGlobalOnly(global, registry, key);
    if (found.source === "global" && HOOK_ANSWERS.includes(found.value)) answers[key] = found.value === "scoped" ? "ask" : found.value;
  }
  return answers;
}
