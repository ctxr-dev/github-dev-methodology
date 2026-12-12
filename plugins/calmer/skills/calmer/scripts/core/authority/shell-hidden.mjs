import { bodySubstitutions, dollarParen, matchClose, skipBacktick } from "./scan.mjs";

const EXPANSION_FLAGS = /\$\{\([^)]*e[^)]*\)/;

const opensSubstitution = (text, i) => text[i] === "`" || (text[i] === "$" && text[i + 1] === "(");
const skipSubstitution = (text, i) => (text[i] === "`" ? skipBacktick(text, i) : dollarParen(text, i).stop);

function substitutionInSubscript(text) {
  let depth = 0;
  let quote = "";
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === "\\" && text[i + 1] === "]") i += 1;
    else if (quote === "" && (c === "'" || c === '"')) quote = c;
    else if (c === quote) quote = "";
    else if (c === "[") depth += 1;
    else if (c === "]") depth = quote === "" ? Math.max(0, depth - 1) : depth;
    else if (opensSubstitution(text, i)) {
      if (depth > 0) return true;
      if (quote !== "'") i = skipSubstitution(text, i);
    } else if (c === "$" && text[i + 1] === "{" && depth > 0) {
      const end = matchClose(text, i + 2, "{", "}");
      if (end < 0 || bodySubstitutions(text.slice(i, end + 1)).length > 0) return true;
      if (quote !== "'") i = end;
    }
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
  return bodySubstitutions(word.value).filter((sub) => !live.has(sub.text));
}

export const zshFlagEvaluates = (word) => EXPANSION_FLAGS.test(word.raw);
