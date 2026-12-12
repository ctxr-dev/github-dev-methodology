import { charge } from "./scan-budget.mjs";
import { dollarParen, matchClose, skipBacktick } from "./scan.mjs";

const VARIABLE_START = /[A-Za-z_0-9@*#?!$-]/;
const GROUP_NAME = /^(?:[A-Za-z_][A-Za-z0-9_]*|[0-9]+|[@*#?$!-])/;
const LEADING_OPERATOR = /^[!#](?=[A-Za-z_0-9@*])/;
const LVALUE_HEAD = /^[A-Za-z_][A-Za-z0-9_]*\[/;
const NOT_A_SUBSTRING = "-+=?";
const PROMPT_SUBSTITUTION_FLAGS = /^\([^)]*%[^)]*%[^)]*\)/;

function groupEnd(text, at) {
  const end = matchClose(text, at + 2, "{", "}");
  return end < 0 ? text.length : end;
}

function topLevelGroups(text) {
  const found = [];
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === "\\") i += 1;
    else if (c === "`") i = skipBacktick(text, i);
    else if (c === "$" && text[i + 1] === "(") i = dollarParen(text, i).stop;
    else if (c === "$" && text[i + 1] === "{") {
      const end = groupEnd(text, i);
      found.push(text.slice(i + 2, end));
      i = end;
    }
  }
  return found;
}

function subscriptEnd(text) {
  const close = matchClose(text, 1, "[", "]");
  return close < 0 ? text.length : close;
}

function groupHolds(inner) {
  if (PROMPT_SUBSTITUTION_FLAGS.test(inner)) return true;
  if (inner.startsWith("${")) return groupsHold(inner);
  const stripped = LEADING_OPERATOR.test(inner) ? inner.slice(1) : inner;
  const name = GROUP_NAME.exec(stripped);
  if (name === null) return false;
  let rest = stripped.slice(name[0].length);
  if (rest[0] === "[") {
    const end = subscriptEnd(rest);
    if (holdsSubscriptVariable(rest.slice(1, end))) return true;
    rest = rest.slice(end + 1);
  }
  if (rest === "@P") return true;
  if (rest[0] === ":" && !NOT_A_SUBSTRING.includes(rest[1] ?? "-")) return holdsSubscriptVariable(rest.slice(1));
  return topLevelGroups(rest).some(groupHolds);
}

export const groupsHold = (text) => topLevelGroups(text).some(groupHolds);

export function holdsSubscriptVariable(text) {
  charge(text.length, 0);
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === "\\") i += 1;
    else if (c === "`") i = skipBacktick(text, i);
    else if (c === "$" && text[i + 1] === "(") i = dollarParen(text, i).stop;
    else if (c === "$" && text[i + 1] === "{") {
      if (depth > 0) return true;
      const end = groupEnd(text, i);
      if (groupHolds(text.slice(i + 2, end))) return true;
      i = end;
    } else if (c === "$" && VARIABLE_START.test(text[i + 1] ?? "")) {
      if (depth > 0) return true;
    } else if (c === "[") depth += 1;
    else if (c === "]") depth = Math.max(0, depth - 1);
  }
  return false;
}

export function lvalueHolds(value) {
  const head = LVALUE_HEAD.exec(value);
  if (head === null) return false;
  const subscript = value.slice(head[0].length - 1);
  return holdsSubscriptVariable(subscript.slice(0, subscriptEnd(subscript) + 1));
}

export function arithmeticCommandHolds(text) {
  for (let at = text.indexOf("(("); at >= 0; at = text.indexOf("((", at + 1)) {
    if (text[at - 1] === "$") continue;
    const end = matchClose(text, at + 2, "(", ")");
    if (end >= 0 && text[end + 1] === ")" && holdsSubscriptVariable(text.slice(at + 2, end))) return true;
  }
  return false;
}
