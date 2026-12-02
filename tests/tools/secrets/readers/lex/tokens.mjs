export class Skip extends Error {}

const OPENERS = new Set(["(", "[", "{"]);
const CLOSERS = new Set([")", "]", "}"]);

export const isPunct = (token, value) => token?.type === "punct" && token.value === value;
export const isId = (token, value) => token?.type === "id" && (value === undefined || token.value === value);

export function closeIndex(tokens, open) {
  let depth = 0;
  for (let at = open; at < tokens.length; at += 1) {
    const token = tokens[at];
    if (token.type !== "punct") continue;
    if (OPENERS.has(token.value)) depth += 1;
    else if (CLOSERS.has(token.value)) {
      depth -= 1;
      if (depth === 0) return at;
    }
  }
  throw new Skip("unbalanced brackets");
}

export function splitTop(tokens, separator) {
  const parts = [];
  let depth = 0;
  let from = 0;
  tokens.forEach((token, at) => {
    if (token.type !== "punct") return;
    if (OPENERS.has(token.value)) depth += 1;
    else if (CLOSERS.has(token.value)) depth -= 1;
    else if (token.value === separator && depth === 0) {
      parts.push(tokens.slice(from, at));
      from = at + 1;
    }
  });
  parts.push(tokens.slice(from));
  return parts;
}

export function statementEnd(tokens, from) {
  let depth = 0;
  for (let at = from; at < tokens.length; at += 1) {
    const token = tokens[at];
    if (token.type !== "punct") continue;
    if (OPENERS.has(token.value)) depth += 1;
    else if (CLOSERS.has(token.value)) {
      depth -= 1;
      if (depth < 0) return at;
    } else if (token.value === ";" && depth === 0) return at;
  }
  return tokens.length;
}
