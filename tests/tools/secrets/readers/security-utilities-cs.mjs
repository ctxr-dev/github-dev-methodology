import { tokenize } from "./lex/csharp.mjs";
import { Skip, closeIndex, isId, isPunct, splitTop, statementEnd } from "./lex/tokens.mjs";
import { WELL_KNOWN_SOURCE } from "./lex/wellknown.mjs";

const MAX_DEPTH = 32;
const TYPE_KEYWORDS = new Set(["class", "struct", "interface", "enum", "record"]);
const HEURISTIC_CONFIDENCE = new Set(["LowConfidence", "MediumConfidence"]);
const REGEX_ESCAPES = { " ": "\\ ", "\t": "\\t", "\n": "\\n", "\r": "\\r", "\f": "\\f", "\v": "\\v" };

function constantTable(body) {
  const table = new Map();
  let depth = 0;
  body.forEach((token, at) => {
    if (token.type === "punct") {
      if ("([{".includes(token.value)) depth += 1;
      else if (")]}".includes(token.value)) depth -= 1;
      return;
    }
    const modifier = isId(token, "const") || isId(token, "readonly");
    if (depth !== 0 || !modifier || !isId(body[at + 1]) || !isId(body[at + 2]) || !isPunct(body[at + 3], "=")) return;
    table.set(body[at + 2].value, body.slice(at + 4, statementEnd(body, at + 4)));
  });
  return table;
}

function classesOf(tokens) {
  const found = [];
  for (let at = 0; at < tokens.length - 1; at += 1) {
    if (!isId(tokens[at], "class") || !isId(tokens[at + 1])) continue;
    const open = tokens.findIndex((token, index) => index > at && isPunct(token, "{"));
    if (open === -1) continue;
    const close = closeIndex(tokens, open);
    found.push({ name: tokens[at + 1].value, body: tokens.slice(open + 1, close) });
    at = close;
  }
  return found;
}

function makeClass(file, { name, body }) {
  return { name, body, file, table: constantTable(body), cache: new Map(), resolving: new Set() };
}

const BUILT_IN = classesOf(tokenize(WELL_KNOWN_SOURCE)).map((entry) => [entry.name, entry]);

function resolve(scope, name) {
  if (scope.cache.has(name)) return scope.cache.get(name);
  if (!scope.table.has(name)) throw new Skip(`unknown constant ${name}`);
  if (scope.resolving.has(name)) throw new Skip("circular constant");
  scope.resolving.add(name);
  try {
    const value = evaluate(scope.table.get(name), scope);
    scope.cache.set(name, value);
    return value;
  } finally {
    scope.resolving.delete(name);
  }
}

function trimParens(tokens) {
  let current = tokens;
  while (isPunct(current[0], "(") && closeIndex(current, 0) === current.length - 1) current = current.slice(1, -1);
  return current;
}

function stringValue(token, scope, depth) {
  return token.parts
    .map((part) => (part.expr === undefined ? part.text : evaluate(tokenize(part.expr), scope, depth + 1)))
    .join("");
}

function regexEscape(text) {
  return text.replace(/[\\*+?|{[()^$.# \t\n\r\f\v]/g, (char) => REGEX_ESCAPES[char] ?? `\\${char}`);
}

function evaluate(raw, scope, depth = 0) {
  if (depth > MAX_DEPTH) throw new Skip("too deep");
  const tokens = trimParens(raw);
  if (tokens.length === 0) throw new Skip("empty expression");
  const pieces = splitTop(tokens, "+");
  if (pieces.length > 1) return pieces.map((piece) => evaluate(piece, scope, depth + 1)).join("");
  const [first] = tokens;
  if (tokens.length === 1 && first.type === "string") return stringValue(first, scope, depth);
  if (tokens.length === 1 && isId(first)) return resolve(scope, first.value);
  if (tokens.length === 3 && isId(first) && isPunct(tokens[1], ".") && isId(tokens[2])) {
    const owner = scope.file.get(first.value);
    if (!owner) throw new Skip(`unknown class ${first.value}`);
    return resolve(owner, tokens[2].value);
  }
  const call = isPunct(tokens[1] ?? tokens[0], "(") ? 1 : isPunct(tokens[3], "(") ? 3 : -1;
  const closed = call !== -1 && closeIndex(tokens, call) === tokens.length - 1;
  if (closed && call === 1 && isId(first, "nameof")) return tokens.slice(2, -1).filter((token) => isId(token)).at(-1)?.value ?? "";
  if (closed && call === 3 && isId(first, "Regex") && isId(tokens[2], "Escape")) return regexEscape(evaluate(tokens.slice(4, -1), scope, depth + 1));
  throw new Skip("unsupported expression");
}

function assignment(body, name) {
  const at = body.findIndex((token, index) => isId(token, name) && isPunct(body[index + 1], "=") && !isPunct(body[index - 1], "."));
  return at === -1 ? null : body.slice(at + 2, statementEnd(body, at + 2));
}

function methodBody(body, name) {
  const at = body.findIndex((token, index) => isId(token, name) && isPunct(body[index + 1], "(") && isPunct(body[index + 2], ")") && isPunct(body[index + 3], "{"));
  return at === -1 ? null : body.slice(at + 4, closeIndex(body, at + 3));
}

function literalExamples(scope) {
  const method = methodBody(scope.body, "GenerateTruePositiveExamples");
  if (!method) return [];
  const found = [];
  method.forEach((token, at) => {
    if (!isId(token, "yield") || !isId(method[at + 1], "return")) return;
    try {
      const value = evaluate(method.slice(at + 2, statementEnd(method, at + 2)), scope);
      if (value !== "" && !found.includes(value)) found.push(value);
    } catch {
      return;
    }
  });
  return found;
}

function identity(scope) {
  const read = (name) => {
    const expression = assignment(scope.body, name);
    if (!expression) return null;
    try {
      return evaluate(expression, scope);
    } catch {
      return null;
    }
  };
  const id = read("Id")?.replaceAll("/", "-");
  const name = read("Name") ?? scope.name;
  return id ? `${id}-${name}` : name;
}

function toRaw(scope) {
  const expression = assignment(scope.body, "Pattern");
  if (!expression) return null;
  const regex = evaluate(expression, scope);
  const raw = { id: identity(scope), regex };
  const examples = literalExamples(scope);
  if (examples.length > 0) raw.examples = examples;
  const metadata = assignment(scope.body, "DetectionMetadata") ?? [];
  if (metadata.some((token) => isId(token) && HEURISTIC_CONFIDENCE.has(token.value))) raw.heuristic = true;
  return raw;
}

export function read(text, _path) {
  const tokens = tokenize(text);
  const classes = classesOf(tokens);
  if (!tokens.some((token) => isId(token) && TYPE_KEYWORDS.has(token.value))) throw new Error("not a C# file with a type declaration");
  const file = new Map(BUILT_IN.map(([name, entry]) => [name, makeClass(null, entry)]));
  for (const scope of file.values()) scope.file = file;
  const scopes = classes.map((entry) => makeClass(file, entry));
  for (const scope of scopes) file.set(scope.name, scope);
  const rules = [];
  for (const scope of scopes) {
    try {
      const raw = toRaw(scope);
      if (raw) rules.push(raw);
    } catch {
      continue;
    }
  }
  return rules;
}
