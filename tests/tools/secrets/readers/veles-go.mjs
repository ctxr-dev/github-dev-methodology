import { assertGoSource, callLiteral, isIdent, isPunct, tokenize } from "./go/lexer.mjs";

const NOT_A_NAME_BEFORE_ASSIGN = new Set(["=", "!", "<", ">"]);

function idPrefix(path) {
  const segments = path.replaceAll("\\", "/").split("/").filter((segment) => segment !== "");
  const anchor = segments.indexOf("secrets");
  const kept = anchor === -1 ? segments : segments.slice(anchor + 1);
  return kept.join("/").replace(/\.go$/, "");
}

function assignedName(tokens, callAt) {
  const previous = tokens[callAt - 1];
  if (isPunct(previous, ":") && isIdent(tokens[callAt - 2])) return tokens[callAt - 2].value;
  if (!isPunct(previous, "=")) return null;
  let nameAt = callAt - 2;
  if (isPunct(tokens[nameAt], ":")) nameAt -= 1;
  else if (tokens[nameAt]?.type === "punct" && NOT_A_NAME_BEFORE_ASSIGN.has(tokens[nameAt].value)) return null;
  return isIdent(tokens[nameAt]) ? tokens[nameAt].value : null;
}

function isRegexpCall(tokens, at) {
  return isIdent(tokens[at], "regexp") && !isPunct(tokens[at - 1], ".") && isPunct(tokens[at + 1], ".") && isIdent(tokens[at + 2], "MustCompile") && isPunct(tokens[at + 3], "(");
}

function uniqueId(base, taken) {
  let candidate = base;
  for (let count = 2; taken.has(candidate); count += 1) candidate = `${base}-${count}`;
  taken.add(candidate);
  return candidate;
}

export function read(text, path) {
  const tokens = tokenize(text);
  assertGoSource(tokens);
  const prefix = idPrefix(path);
  const taken = new Set();
  const rules = [];
  let ordinal = 0;
  tokens.forEach((_, at) => {
    if (!isRegexpCall(tokens, at)) return;
    ordinal += 1;
    const literal = callLiteral(tokens, at + 3);
    if (literal === null) return;
    const name = assignedName(tokens, at) ?? `regexp-${ordinal}`;
    rules.push({ id: uniqueId(`${prefix}/${name}`, taken), regex: literal.value });
  });
  return rules;
}
