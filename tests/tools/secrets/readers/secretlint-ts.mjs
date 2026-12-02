import { cook, tokenize } from "./lex/typescript.mjs";
import { Skip, closeIndex, isId, isPunct, splitTop, statementEnd } from "./lex/tokens.mjs";

const MAX_DEPTH = 32;

function constantTable(tokens) {
  const table = new Map();
  let depth = 0;
  for (let at = 0; at < tokens.length; at += 1) {
    const token = tokens[at];
    if (token.type === "punct") {
      if ("([{".includes(token.value)) depth += 1;
      else if (")]}".includes(token.value)) depth -= 1;
    }
    if (depth !== 0 || !isId(token, "const") || !isId(tokens[at + 1])) continue;
    const end = statementEnd(tokens, at);
    const equals = tokens.slice(at, end).findIndex((candidate) => isPunct(candidate, "="));
    if (equals !== -1) table.set(tokens[at + 1].value, tokens.slice(at + equals + 1, end));
    at = end;
  }
  return table;
}

function makeScope(tokens, parent) {
  return { table: constantTable(tokens), cache: new Map(), resolving: new Set(), parent };
}

function lookup(name, scope) {
  for (let current = scope; current; current = current.parent) {
    if (current.cache.has(name)) return current.cache.get(name);
    if (!current.table.has(name)) continue;
    if (current.resolving.has(name)) throw new Skip("circular constant");
    current.resolving.add(name);
    try {
      const value = evaluate(current.table.get(name), current);
      current.cache.set(name, value);
      return value;
    } finally {
      current.resolving.delete(name);
    }
  }
  throw new Skip(`unknown identifier ${name}`);
}

function trimParens(tokens) {
  let current = tokens;
  while (isPunct(current[0], "(") && closeIndex(current, 0) === current.length - 1) current = current.slice(1, -1);
  return current;
}

function textOf(value) {
  if (typeof value === "string") return value;
  if (value?.kind === "regex") return value.source;
  throw new Skip("not a string");
}

function templateText(parts, scope, raw) {
  return parts
    .map((part) => {
      if (part.expr !== undefined) return textOf(evaluate(tokenize(part.expr), scope));
      return raw ? part.raw : cook(part.raw);
    })
    .join("");
}

function buildRegex(tokens, scope) {
  const args = splitTop(tokens.slice(1, -1), ",").filter((part) => part.length > 0);
  if (args.length === 0 || args.length > 2) throw new Skip("RegExp arguments");
  const source = textOf(evaluate(args[0], scope));
  const flags = args.length === 2 ? textOf(evaluate(args[1], scope)) : "";
  return { kind: "regex", source, flags };
}

function evaluateArrowCall(tokens, scope, depth) {
  const close = closeIndex(tokens, 0);
  const inner = tokens.slice(1, close);
  const callOk = tokens.length === close + 3 && isPunct(tokens[close + 1], "(") && isPunct(tokens[close + 2], ")");
  const arrowOk = isPunct(inner[0], "(") && isPunct(inner[1], ")") && isPunct(inner[2], "=>") && isPunct(inner[3], "{");
  if (!callOk || !arrowOk || closeIndex(inner, 3) !== inner.length - 1) throw new Skip("unsupported call");
  const body = inner.slice(4, -1);
  const local = makeScope(body, scope);
  const start = body.findIndex((token, at) => isId(token, "return") && !isPunct(body[at - 1], "."));
  if (start === -1) throw new Skip("no return");
  return evaluate(body.slice(start + 1, statementEnd(body, start + 1)), local, depth + 1);
}

function evaluate(raw, scope, depth = 0) {
  if (depth > MAX_DEPTH) throw new Skip("too deep");
  const tokens = trimParens(raw);
  if (tokens.length === 0) throw new Skip("empty expression");
  const pieces = splitTop(tokens, "+");
  if (pieces.length > 1) return pieces.map((piece) => textOf(evaluate(piece, scope, depth + 1))).join("");
  const [first] = tokens;
  if (tokens.length === 1) {
    if (first.type === "regex") return { kind: "regex", source: first.source, flags: first.flags };
    if (first.type === "string") return first.value;
    if (first.type === "template") return templateText(first.parts, scope, false);
    if (first.type === "id") return lookup(first.value, scope);
  }
  if (isId(first, "new") && isId(tokens[1], "RegExp") && isPunct(tokens[2], "(") && closeIndex(tokens, 2) === tokens.length - 1) {
    return buildRegex(tokens.slice(2), scope);
  }
  if (isId(first, "String") && isPunct(tokens[1], ".") && isId(tokens[2], "raw") && tokens.length === 4 && tokens[3].type === "template") {
    return templateText(tokens[3].parts, scope, true);
  }
  if (isPunct(first, "(")) return evaluateArrowCall(tokens, scope, depth);
  throw new Skip("unsupported expression");
}

function patternsArray(tokens) {
  for (let at = 0; at < tokens.length - 2; at += 1) {
    if (isId(tokens[at], "patterns") && isPunct(tokens[at + 1], ":") && isPunct(tokens[at + 2], "[")) {
      return tokens.slice(at + 3, closeIndex(tokens, at + 2));
    }
  }
  return null;
}

function properties(entry) {
  const props = new Map();
  for (const part of splitTop(entry.slice(1, -1), ",")) {
    const [key] = part;
    if ((isId(key) || key?.type === "string") && isPunct(part[1], ":")) props.set(key.value, part.slice(2));
  }
  return props;
}

function keywordsOf(tokens) {
  if (!tokens || !isPunct(tokens[0], "[")) return [];
  const words = [];
  for (const element of splitTop(tokens.slice(1, -1), ",")) {
    if (element.length === 1 && element[0].type === "string") words.push(element[0].value);
    else if (isPunct(element[0], "{")) {
      const word = properties(element).get("keyword");
      if (word?.length === 1 && word[0].type === "string") words.push(word[0].value);
    }
  }
  return words;
}

function directoryName(path) {
  const segments = String(path).replaceAll("\\", "/").split("/").filter(Boolean);
  if (segments.at(-1) === "index.ts" && segments.length > 1) return segments.at(-2);
  return (segments.at(-1) ?? "rule").replace(/\.[^.]+$/, "");
}

function toRaw(entry, scope, id) {
  if (!isPunct(entry[0], "{") || closeIndex(entry, 0) !== entry.length - 1) throw new Skip("not an object");
  const props = properties(entry);
  if (!props.has("pattern")) throw new Skip("no pattern");
  const pattern = evaluate(props.get("pattern"), scope);
  if (pattern?.kind !== "regex") throw new Skip("pattern is not a regex");
  const raw = { id, regex: pattern.source };
  if (pattern.flags !== "") raw.flags = pattern.flags;
  const keywords = keywordsOf(props.get("keywords"));
  if (keywords.length > 0) raw.keywords = keywords;
  return raw;
}

export function read(text, path) {
  const tokens = tokenize(text);
  if (!tokens.some((token) => isId(token, "SecretLintRuleCreator"))) throw new Error("not a secretlint rule file");
  const array = patternsArray(tokens);
  if (array === null) return [];
  const scope = makeScope(tokens, null);
  const name = directoryName(path);
  const entries = splitTop(array, ",").filter((entry) => entry.length > 0);
  const rules = [];
  entries.forEach((entry, index) => {
    try {
      rules.push(toRaw(entry, scope, entries.length === 1 ? name : `${name}-${index + 1}`));
    } catch {
      return;
    }
  });
  return rules;
}
