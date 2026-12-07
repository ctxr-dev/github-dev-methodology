import { LOCK_KEYS } from "../init/cards.mjs";
import { resolve } from "../registry/resolve.mjs";
import { isActive } from "./activation.mjs";

const NEVER_ENFORCED = "permissions.commit";
const ANSWERS = Object.freeze(["ask", "scoped", "never"]);
const NO_LOCK = Object.freeze({ value: null, source: "none" });

export const repoIsSetUp = (layers) => isActive(layers.find((layer) => String(layer.scope).startsWith("repo")));
export const reachedWithoutSetup = (key) => LOCK_KEYS.includes(key);

export function enforcedWithoutSetup(layers, registry, key) {
  if (key === NEVER_ENFORCED) return { ...NO_LOCK };
  const found = resolve(layers, registry, { mode: "global-only" }, key);
  if (found.source !== "global" || !ANSWERS.includes(found.value)) return { ...NO_LOCK };
  return { value: found.value === "scoped" ? "ask" : found.value, source: "global" };
}
