import { tokenize } from "./graphql.mjs";

const isPunct = (token, value) => token?.kind === "punct" && token.value === value;

class Reader {
  constructor(tokens) {
    this.tokens = tokens;
    this.at = 0;
  }

  peek(offset = 0) {
    return this.tokens[this.at + offset];
  }

  next() {
    const token = this.tokens[this.at];
    this.at += 1;
    return token;
  }

  skipBalanced(open, close) {
    let depth = 0;
    do {
      const token = this.next();
      if (isPunct(token, open)) depth += 1;
      else if (isPunct(token, close)) depth -= 1;
    } while (depth > 0 && this.at < this.tokens.length);
  }
}

function readValue(reader) {
  const token = reader.next();
  if (isPunct(token, "$")) return { variable: reader.next().value };
  if (isPunct(token, "[")) {
    const items = [];
    while (!isPunct(reader.peek(), "]") && reader.peek() !== undefined) items.push(readValue(reader));
    reader.next();
    return { list: items };
  }
  if (isPunct(token, "{")) {
    reader.at -= 1;
    reader.skipBalanced("{", "}");
    return { object: true };
  }
  if (token.kind === "string") return { literal: JSON.parse(token.value.startsWith('"""') ? JSON.stringify(token.value.slice(3, -3)) : token.value) };
  if (token.kind === "number") return { literal: Number(token.value) };
  if (token.value === "true" || token.value === "false") return { literal: token.value === "true" };
  return { literal: token.value === "null" ? null : token.value };
}

function readArguments(reader) {
  const args = {};
  reader.next();
  while (!isPunct(reader.peek(), ")") && reader.peek() !== undefined) {
    const name = reader.next().value;
    reader.next();
    args[name] = readValue(reader);
  }
  reader.next();
  return args;
}

function skipDirectives(reader) {
  while (isPunct(reader.peek(), "@")) {
    reader.next();
    reader.next();
    if (isPunct(reader.peek(), "(")) reader.skipBalanced("(", ")");
  }
}

function readSelectionSet(reader) {
  const nodes = [];
  reader.next();
  while (!isPunct(reader.peek(), "}") && reader.peek() !== undefined) {
    if (reader.peek().kind === "spread") {
      reader.next();
      if (reader.peek().value === "on" && reader.peek(1)?.kind === "name") {
        reader.next();
        const on = reader.next().value;
        skipDirectives(reader);
        nodes.push({ type: "inline", on, selections: readSelectionSet(reader) });
      } else if (isPunct(reader.peek(), "{") || isPunct(reader.peek(), "@")) {
        skipDirectives(reader);
        nodes.push({ type: "inline", on: null, selections: readSelectionSet(reader) });
      } else nodes.push({ type: "spread", name: reader.next().value });
    } else {
      let name = reader.next().value;
      let alias = null;
      if (isPunct(reader.peek(), ":")) {
        reader.next();
        alias = name;
        name = reader.next().value;
      }
      const args = isPunct(reader.peek(), "(") ? readArguments(reader) : {};
      skipDirectives(reader);
      const selections = isPunct(reader.peek(), "{") ? readSelectionSet(reader) : [];
      nodes.push({ type: "field", name, alias, args, selections });
    }
  }
  reader.next();
  return nodes;
}

export function parseOperation(query) {
  const reader = new Reader(tokenize(String(query)));
  const fragments = {};
  let selections = [];
  while (reader.peek() !== undefined) {
    const token = reader.peek();
    if (token.kind === "name" && token.value === "fragment") {
      reader.next();
      const name = reader.next().value;
      reader.next();
      const on = reader.next().value;
      skipDirectives(reader);
      fragments[name] = { on, selections: readSelectionSet(reader) };
    } else if (isPunct(token, "{")) selections = readSelectionSet(reader);
    else if (isPunct(token, "(")) reader.skipBalanced("(", ")");
    else reader.next();
  }
  return { selections, fragments };
}

function resolveValue(value, variables) {
  if (value.variable !== undefined) return variables[value.variable] ?? null;
  if (value.list !== undefined) return value.list.map((item) => resolveValue(item, variables));
  if (value.object) return {};
  return value.literal;
}

export function argumentsOf(field, variables = {}) {
  return Object.fromEntries(Object.entries(field.args).map(([name, value]) => [name, resolveValue(value, variables)]));
}

export const rootField = (selections, name) => selections.find((node) => node.type === "field" && node.name === name) ?? null;

function merge(into, key, value) {
  const current = into[key];
  if (current !== null && typeof current === "object" && value !== null && typeof value === "object" && !Array.isArray(current)) Object.assign(current, value);
  else into[key] = value;
}

export function projectField(node, value, context) {
  if (value === undefined || value === null) return null;
  if (node.selections.length === 0) return value;
  if (Array.isArray(value)) return value.map((item) => projectField(node, item, context));
  return pick(node.selections, value, context);
}

const applies = (on, source) => on === null || source?.__typename === undefined || source.__typename === on;

export function pick(nodes, source, context) {
  const out = {};
  for (const node of nodes) {
    if (node.type === "field") {
      const key = node.alias ?? node.name;
      merge(out, key, node.name === "__typename" ? (source?.__typename ?? null) : projectField(node, source?.[node.name], context));
    } else {
      const inner = node.type === "spread" ? context.fragments[node.name] : node;
      if (inner !== undefined && applies(inner.on, source)) for (const [key, value] of Object.entries(pick(inner.selections, source, context))) merge(out, key, value);
    }
  }
  return out;
}
