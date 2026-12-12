import { nestedSubstitutions } from "./scan.mjs";

const EXPANSION_FLAGS = /\$\{\([^)]*e[^)]*\)/;

function substitutionInSubscript(text) {
  let open = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === "[") open = true;
    else if (c === "]") open = false;
    else if (open && (c === "`" || (c === "$" && text[i + 1] === "("))) return true;
  }
  return false;
}

export function trapActions(segment) {
  const args = segment.words.slice(1);
  let at = 0;
  while (at < args.length && args[at].value.startsWith("-") && args[at].value !== "-") {
    at += 1;
    if (args[at - 1].value === "--") break;
  }
  const [action, ...signals] = args.slice(at);
  return action !== undefined && signals.length > 0 && action.value !== "-" && action.value !== "" ? [action.value] : [];
}

export function aliasValues(segment) {
  const definitions = segment.words.slice(1).filter((word) => !word.value.startsWith("-") && word.value.indexOf("=") > 0);
  return definitions.map((word) => word.value.slice(word.value.indexOf("=") + 1)).filter((value) => value !== "");
}

export function subscriptSubstitutions(word) {
  if (!substitutionInSubscript(word.value) || (word.bareOnly && !word.flags?.backslash)) return [];
  const live = new Set(word.subs.map((sub) => sub.text));
  return nestedSubstitutions(word.value).filter((sub) => !live.has(sub.text));
}

export const zshFlagEvaluates = (word) => EXPANSION_FLAGS.test(word.raw);
