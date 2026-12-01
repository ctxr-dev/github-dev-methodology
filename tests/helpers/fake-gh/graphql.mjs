const OPERATION_TYPES = new Set(["query", "mutation", "subscription"]);
const NAME_START = /[A-Za-z_]/;
const NAME_PART = /[A-Za-z0-9_]/;
const NUMBER_START = /[-0-9]/;
const NUMBER_PART = /[-+0-9.eE]/;

function skipString(text, index) {
  if (text.startsWith('"""', index)) {
    const end = text.indexOf('"""', index + 3);
    return end < 0 ? text.length : end + 3;
  }
  let at = index + 1;
  while (at < text.length && text[at] !== '"') at += text[at] === "\\" ? 2 : 1;
  return at + 1;
}

function readName(text, index) {
  let end = index;
  while (end < text.length && NAME_PART.test(text[end])) end += 1;
  return end;
}

export function tokenize(text) {
  const found = [];
  let at = 0;
  while (at < text.length) {
    const char = text[at];
    if (/\s/.test(char) || char === ",") at += 1;
    else if (char === "#") {
      const end = text.indexOf("\n", at);
      at = end < 0 ? text.length : end + 1;
    } else if (char === '"') {
      const end = skipString(text, at);
      found.push({ kind: "string", value: text.slice(at, end) });
      at = end;
    } else if (NAME_START.test(char)) {
      const end = readName(text, at);
      found.push({ kind: "name", value: text.slice(at, end) });
      at = end;
    } else if (NUMBER_START.test(char)) {
      let end = at + 1;
      while (end < text.length && NUMBER_PART.test(text[end])) end += 1;
      found.push({ kind: "number", value: text.slice(at, end) });
      at = end;
    } else if (text.startsWith("...", at)) {
      found.push({ kind: "spread", value: "..." });
      at += 3;
    } else {
      found.push({ kind: "punct", value: char });
      at += 1;
    }
  }
  return found;
}

const isPunct = (token, value) => token?.kind === "punct" && token.value === value;

function skipBalanced(tokens, start, open, close) {
  let depth = 0;
  let at = start;
  for (; at < tokens.length; at += 1) {
    if (isPunct(tokens[at], open)) depth += 1;
    else if (isPunct(tokens[at], close)) {
      depth -= 1;
      if (depth === 0) return at + 1;
    }
  }
  return at;
}

function operationStart(tokens) {
  let at = 0;
  while (at < tokens.length) {
    const token = tokens[at];
    if (token.kind === "name" && token.value === "fragment") {
      while (at < tokens.length && !isPunct(tokens[at], "{")) at += 1;
      at = skipBalanced(tokens, at, "{", "}");
    } else return at;
  }
  return at;
}

function readHeader(tokens, start) {
  let at = start;
  let type = "query";
  let name = null;
  if (tokens[at]?.kind === "name" && OPERATION_TYPES.has(tokens[at].value)) {
    type = tokens[at].value;
    at += 1;
    if (tokens[at]?.kind === "name") {
      name = tokens[at].value;
      at += 1;
    }
  }
  while (at < tokens.length && !isPunct(tokens[at], "{")) {
    at = isPunct(tokens[at], "(") ? skipBalanced(tokens, at, "(", ")") : at + 1;
  }
  return { type, name, selection: at };
}

function rootFieldsOf(tokens, selectionStart) {
  const roots = [];
  let depth = 0;
  let at = selectionStart;
  while (at < tokens.length) {
    const token = tokens[at];
    if (isPunct(token, "{")) depth += 1;
    else if (isPunct(token, "}")) {
      depth -= 1;
      if (depth === 0) break;
    } else if (depth === 1 && isPunct(token, "(")) {
      at = skipBalanced(tokens, at, "(", ")");
      continue;
    } else if (depth === 1 && isPunct(token, "@")) {
      at += 2;
      continue;
    } else if (depth === 1 && token.kind === "name") {
      const aliased = isPunct(tokens[at + 1], ":") && tokens[at + 2]?.kind === "name";
      roots.push(aliased ? tokens[at + 2].value : token.value);
      if (aliased) at += 2;
    }
    at += 1;
  }
  return roots;
}

export function parseDocument(text) {
  const tokens = tokenize(String(text));
  const { type, name, selection } = readHeader(tokens, operationStart(tokens));
  return { type, operation: name, roots: rootFieldsOf(tokens, selection) };
}
