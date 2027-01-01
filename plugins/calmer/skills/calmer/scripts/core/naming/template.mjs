import { NamingError } from "./errors.mjs";
import { FREE_TEXT, KINDS, NAMES, NAMES_TEXT, parseTransform } from "./tokens.mjs";

export const MAX_TEMPLATE_LENGTH = 4000;
export const MAX_GROUP_DEPTH = 8;
const ESCAPABLE = "<>[]\\";

function readToken(source, start, kind) {
  const close = source.indexOf(">", start + 1);
  const next = source.indexOf("<", start + 1);
  if (close === -1 || (next !== -1 && next < close)) {
    if (kind === "body") return null;
    throw new NamingError("unclosed-name", "a < has no closing >; write \\< to print the character");
  }
  const inner = source.slice(start + 1, close);
  const colon = inner.indexOf(":");
  const name = colon === -1 ? inner : inner.slice(0, colon);
  if (!NAMES.includes(name)) {
    if (kind === "body") return null;
    throw new NamingError("unknown-name", `unknown name: ${name} (the names are ${NAMES_TEXT})`);
  }
  const transform = colon === -1 ? null : parseTransform(inner.slice(colon + 1));
  if (kind === "branch" && transform?.kind === "hash") throw new NamingError("hash-on-branch", "the hash transform cannot be used in a branch pattern, because a branch name cannot hold #; use <key> for the digits");
  return { node: { type: "token", name, transform }, end: close };
}

function apart(nodes, before) {
  let previous = before;
  for (const node of nodes) {
    if (node.type === "text") {
      previous = [];
    } else if (node.type === "token") {
      const clash = FREE_TEXT.includes(node.name) ? previous[0] : undefined;
      if (clash !== undefined) throw new NamingError("touching", `<${clash.name}> and <${node.name}> touch; put text between them`);
      previous = FREE_TEXT.includes(node.name) ? [node] : [];
    } else {
      const inside = apart(node.children, previous);
      previous = node.children.some((child) => child.type === "token") ? [...previous, ...inside] : inside;
    }
  }
  return previous;
}

export function parseTemplate(source, kind) {
  if (!KINDS.includes(kind)) throw new NamingError("unknown-kind", `unknown text: ${kind} (the texts are ${KINDS.join(", ")})`);
  if (typeof source !== "string") throw new NamingError("bad-template", "a pattern must be text");
  if (source.length > MAX_TEMPLATE_LENGTH) throw new NamingError("too-long", `a pattern can have at most ${MAX_TEMPLATE_LENGTH} characters`);
  if (kind !== "body" && /[\r\n]/u.test(source)) throw new NamingError("one-line", `the ${kind} pattern must be one line`);
  const root = [];
  const stack = [root];
  let text = "";
  const flush = () => {
    if (text !== "") stack.at(-1).push({ type: "text", value: kind === "body" ? text.replace(/\r\n?/gu, "\n") : text });
    text = "";
  };
  for (let at = 0; at < source.length; at += 1) {
    const char = source[at];
    if (char === "\\") {
      const following = source[at + 1];
      if (following !== undefined && ESCAPABLE.includes(following)) {
        text += following;
        at += 1;
      } else {
        text += char;
      }
    } else if (char === "<") {
      const token = readToken(source, at, kind);
      if (token === null) {
        text += char;
      } else {
        flush();
        stack.at(-1).push(token.node);
        at = token.end;
      }
    } else if (char === "[") {
      if (stack.length > MAX_GROUP_DEPTH) throw new NamingError("too-deep", `groups can nest at most ${MAX_GROUP_DEPTH} deep`);
      flush();
      const group = { type: "group", children: [] };
      stack.at(-1).push(group);
      stack.push(group.children);
    } else if (char === "]") {
      if (stack.length === 1) throw new NamingError("stray-close", "a ] has no opening [; write \\] to print the character");
      flush();
      stack.pop();
    } else {
      text += char;
    }
  }
  flush();
  if (stack.length > 1) throw new NamingError("unclosed-group", "a [ has no closing ]; write \\[ to print the character");
  apart(root, []);
  return root;
}

export function tokensIn(nodes) {
  return nodes.flatMap((node) => {
    if (node.type === "token") return [node];
    return node.type === "group" ? tokensIn(node.children) : [];
  });
}

const textOf = (nodes) => nodes.map((node) => (node.type === "text" ? node.value : node.type === "group" ? textOf(node.children) : "")).join("");

export function emptyGroups(nodes) {
  return nodes.flatMap((node) => {
    if (node.type !== "group") return [];
    return tokensIn(node.children).length === 0 ? [textOf(node.children)] : emptyGroups(node.children);
  });
}
