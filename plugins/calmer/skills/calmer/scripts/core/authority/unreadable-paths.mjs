import { join } from "node:path";
import { textCandidates } from "./protected-interpreter.mjs";
import { createKit } from "./protected-kit.mjs";

const VARIABLE_PREFIX = /^(?:\$\{[^}]*\}|\$\([^)]*\)|\$[A-Za-z_][A-Za-z0-9_]*|`[^`]*`)+(\/.*)$/s;
const kits = new WeakMap();

function kitOf(context) {
  if (!kits.has(context)) kits.set(context, createKit(context));
  return kits.get(context);
}

function sourcesOf(candidate, kit) {
  const rooted = candidate.startsWith("~") || candidate.startsWith("$") ? [] : [{ raw: join(kit.facts.account, candidate), plain: true }];
  const guessed = VARIABLE_PREFIX.exec(candidate);
  const unknownRoot = guessed === null ? [] : [{ raw: join(kit.facts.account, guessed[1]), plain: true }];
  return [{ raw: candidate, plain: true }, { raw: candidate }, ...rooted, ...unknownRoot];
}

export function holdsProtectedPath(text, context) {
  if (typeof context.protectedVerdict !== "function") return false;
  const kit = kitOf(context);
  for (const candidate of textCandidates(text)) {
    for (const source of sourcesOf(candidate, kit)) {
      for (const target of kit.resolve(source)) if (kit.judge(target).some((match) => match.how !== "ancestor")) return true;
    }
  }
  return false;
}
