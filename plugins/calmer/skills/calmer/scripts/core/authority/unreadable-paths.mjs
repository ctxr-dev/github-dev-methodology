import { join } from "node:path";
import { textCandidates } from "./protected-interpreter.mjs";
import { createKit } from "./protected-kit.mjs";

const VARIABLE_PREFIX = /^(?:\$\{[^}]*\}|\$\([^)]*\)|\$[A-Za-z_][A-Za-z0-9_]*|`[^`]*`)+(\/.*)$/s;
const ROOTED_OR_UNKNOWN = /^[~$`]/;
const BARE_HOME = /(?<![\w/.~$-])(?:~|\$HOME|\$\{HOME\})(?![\w/.~-])/g;
const kits = new WeakMap();

function kitOf(context) {
  if (!kits.has(context)) kits.set(context, createKit(context));
  return kits.get(context);
}

function sourcesOf(candidate, kit) {
  const rooted = ROOTED_OR_UNKNOWN.test(candidate) ? [] : [{ raw: join(kit.facts.account, candidate), plain: true }];
  const guessed = VARIABLE_PREFIX.exec(candidate);
  const unknownRoot = guessed === null ? [] : [{ raw: join(kit.facts.account, guessed[1]), plain: true }];
  return [{ raw: candidate, plain: true }, { raw: candidate }, ...rooted, ...unknownRoot];
}

const targetsOf = (candidate, kit) => sourcesOf(candidate, kit).flatMap((source) => kit.resolve(source));

const namesProtected = (candidate, kit) => targetsOf(candidate, kit).some((target) => kit.judge(target).some((match) => match.how !== "ancestor"));

const holdsProtected = (candidate, kit) => targetsOf(candidate, kit).some((target) => kit.reach(target).length > 0);

const candidatesOf = (text) => [...textCandidates(text), ...(text.match(BARE_HOME) ?? [])];

export function holdsProtectedPath(text, context) {
  if (typeof context.protectedVerdict !== "function") return false;
  const kit = kitOf(context);
  return candidatesOf(text).some((candidate) => namesProtected(candidate, kit) || holdsProtected(candidate, kit));
}
