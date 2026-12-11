export const DYNAMIC_STAR = "\u0001";
export const MAX_ALTERNATIVES = 256;
export const MAX_BRACE_TEXT = 4096;

const REGEXP_SPECIALS = /[.*+?^${}()|[\]\\/]/g;
const escapeRegExp = (text) => text.replace(REGEXP_SPECIALS, "\\$&");

export const splitComponents = (path) => path.split("/").filter((part) => part !== "");
export const joinComponents = (components) => `/${components.join("/")}`;
export const startsWithComponents = (components, prefix) => prefix.length <= components.length && prefix.every((part, i) => components[i] === part);
export const sameComponents = (a, b) => a.length === b.length && startsWithComponents(a, b);
export const hasWildcard = (text) => /[*?[\u0001]/.test(text);
export const escapeLiteral = (text) => text.replace(/[*?[\\{}]/g, "\\$&");
export const foldCase = (text) => text.normalize("NFD").toLowerCase().toUpperCase().toLowerCase();

function bracketEnd(text, at) {
  let i = at + 1;
  if (text[i] === "!" || text[i] === "^") i += 1;
  if (text[i] === "]") i += 1;
  while (i < text.length && text[i] !== "]") i += 1;
  return i < text.length ? i : -1;
}

function bracketClass(body) {
  const negate = body[0] === "!" || body[0] === "^";
  const inner = (negate ? body.slice(1) : body).replace(/[\\\]\[^]/g, "\\$&");
  return `[${negate ? "^" : ""}${inner}]`;
}

const expressions = new Map();

function componentExpression(pattern) {
  const cached = expressions.get(pattern);
  if (cached !== undefined) return cached;
  let source = "";
  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i];
    if (char === "*" || char === DYNAMIC_STAR) source += "[^/]*";
    else if (char === "?") source += "[^/]";
    else if (char === "\\") {
      i += 1;
      source += escapeRegExp(pattern[i] ?? "\\");
    } else if (char === "[") {
      const end = bracketEnd(pattern, i);
      if (end < 0) source += "\\[";
      else {
        source += bracketClass(pattern.slice(i + 1, end));
        i = end;
      }
    } else source += escapeRegExp(char);
  }
  const expression = new RegExp(`^${source}$`, "s");
  expressions.set(pattern, expression);
  return expression;
}

export function componentMatches(pattern, name) {
  if (!hasWildcard(pattern) && !pattern.includes("\\")) return pattern === name;
  const first = pattern[0] === "\\" ? pattern[1] : pattern[0];
  const hidden = name.startsWith(".") && first !== "." && first !== DYNAMIC_STAR;
  return !hidden && componentExpression(pattern).test(name);
}

export function patternMatchesComponents(pattern, components, p = 0, c = 0) {
  if (p === pattern.length) return c === components.length;
  if (pattern[p] === "**") {
    for (let k = c; k <= components.length; k += 1) if (patternMatchesComponents(pattern, components, p + 1, k)) return true;
    return false;
  }
  return c < components.length && componentMatches(pattern[p], components[c]) && patternMatchesComponents(pattern, components, p + 1, c + 1);
}

function braceGroup(text) {
  for (let start = 0; start < text.length; start += 1) {
    if (text[start] === "\\") {
      start += 1;
      continue;
    }
    if (text[start] !== "{") continue;
    const options = [];
    let depth = 0;
    let from = start + 1;
    for (let i = start + 1; i < text.length; i += 1) {
      if (text[i] === "\\") i += 1;
      else if (text[i] === "{") depth += 1;
      else if (text[i] === "}" && depth > 0) depth -= 1;
      else if (text[i] === "," && depth === 0) {
        options.push(text.slice(from, i));
        from = i + 1;
      } else if (text[i] === "}") {
        const last = text.slice(from, i);
        if (options.length > 0) return { start, end: i, options: [...options, last] };
        if (/^[^,]*\.\.[^,]*$/.test(last)) return { start, end: i, options: [DYNAMIC_STAR] };
        break;
      }
    }
  }
  return null;
}

export function expandBraces(text, limit = MAX_ALTERNATIVES) {
  if (text.length > MAX_BRACE_TEXT) return null;
  const found = expandAll(text, limit);
  return found.length > limit ? null : found;
}

function expandAll(text, limit) {
  const group = braceGroup(text);
  if (group === null) return [text];
  const results = [];
  for (const option of group.options) {
    for (const rest of expandAll(`${text.slice(0, group.start)}${option}${text.slice(group.end + 1)}`, limit)) {
      results.push(rest);
      if (results.length > limit) return results;
    }
  }
  return results;
}
