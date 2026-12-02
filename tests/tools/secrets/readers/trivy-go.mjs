import { assertGoSource, callLiteral, isIdent, isPunct, stringExpression, tokenize } from "./go/lexer.mjs";

const WRAPPERS = {
  MustCompile: (regex) => regex,
  MustCompileWithoutWordPrefix: (regex, words) => (words.startWord === undefined ? null : `${words.startWord}(${regex})`),
  MustCompileWithBoundaries: (regex, words) => (words.startWord === undefined || words.endWord === undefined ? null : `${words.startWord}(${regex})${words.endWord}`),
};

function wordConstants(tokens) {
  const words = {};
  tokens.forEach((token, at) => {
    const expression = isIdent(token) && isPunct(tokens[at + 1], "=") ? stringExpression(tokens, at + 2) : null;
    if ((token.value === "startWord" || token.value === "endWord") && expression !== null && words[token.value] === undefined) words[token.value] = expression.value;
  });
  return words;
}

function readKeywords(tokens, from) {
  if (!isPunct(tokens[from], "[") || !isPunct(tokens[from + 1], "]") || !isIdent(tokens[from + 2], "string") || !isPunct(tokens[from + 3], "{")) return null;
  const keywords = [];
  let at = from + 4;
  while (!isPunct(tokens[at], "}")) {
    const expression = stringExpression(tokens, at);
    if (expression === null) return null;
    keywords.push(expression.value);
    at = expression.next;
    if (isPunct(tokens[at], ",")) at += 1;
    else if (!isPunct(tokens[at], "}")) return null;
  }
  return keywords;
}

function readRegex(tokens, from, words) {
  const callee = tokens[from];
  if (!isIdent(callee) || !Object.hasOwn(WRAPPERS, callee.value)) return null;
  const literal = callLiteral(tokens, from + 1);
  return literal === null ? null : WRAPPERS[callee.value](literal.value, words);
}

function finish(entry) {
  if (typeof entry.id !== "string" || typeof entry.regex !== "string") return null;
  const rule = { id: entry.id, regex: entry.regex };
  if (entry.keywords !== undefined && entry.keywords !== null && entry.keywords.length > 0) rule.keywords = entry.keywords;
  return rule;
}

function fieldValue(tokens, at, key) {
  return isIdent(tokens[at], key) && isPunct(tokens[at + 1], ":") ? at + 2 : -1;
}

export function read(text, path) {
  const tokens = tokenize(text);
  assertGoSource(tokens);
  if (!tokens.some((token) => isIdent(token, "builtinRules"))) throw new Error(`not a Trivy rule file: ${path}`);
  const words = wordConstants(tokens);
  const rules = [];
  const frames = [];
  tokens.forEach((token, at) => {
    if (isPunct(token, "{")) {
      frames.push({ listsRules: isIdent(tokens[at - 5], "builtinRules") });
      return;
    }
    if (isPunct(token, "}")) {
      const frame = frames.pop() ?? {};
      const rule = frames.at(-1)?.listsRules ? finish(frame) : null;
      if (rule !== null) rules.push(rule);
      return;
    }
    const frame = frames.at(-1);
    if (frame === undefined) return;
    const idAt = fieldValue(tokens, at, "ID");
    if (idAt !== -1 && tokens[idAt]?.type === "string") frame.id = tokens[idAt].value;
    const regexAt = fieldValue(tokens, at, "Regex");
    if (regexAt !== -1) frame.regex = readRegex(tokens, regexAt, words);
    const keywordsAt = fieldValue(tokens, at, "Keywords");
    if (keywordsAt !== -1) frame.keywords = readKeywords(tokens, keywordsAt);
  });
  return rules;
}
