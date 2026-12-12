const RESERVED = new Set(["!", "{", "}", "if", "then", "elif", "else", "while", "until", "do", "time", "coproc", "case", "in", "select", "for", "function", "repeat", "noglob", "nocorrect"]);
const EXTENDED_PREFIXES = new Set(["@", "+", "?", "!"]);
const EVALUATING = /e[^A-Za-z0-9\s]|(?:^|[^A-Za-z_])e[A-Za-z0-9]/;
const PLAIN = /^[A-Za-z0-9_.\/@=*%,[\]:+^-]*$/;

export function globQualifier(tokens, at) {
  const open = tokens[at];
  const word = tokens[at - 1];
  if (open.type !== "op" || open.op !== "(" || word?.type !== "word" || word.end !== open.start) return null;
  if (word.raw.endsWith("=") || RESERVED.has(word.value)) return null;
  const close = tokens.findIndex((token, index) => index > at && token.type === "op" && token.op === ")");
  if (close <= at + 1) return null;
  const content = tokens.slice(at + 1, close).map((token) => token.raw ?? token.op).join(" ").replace(/^#q/, "");
  const evaluates = !EXTENDED_PREFIXES.has(word.raw.at(-1)) && EVALUATING.test(content);
  return { close, evaluates, skip: !evaluates && PLAIN.test(content) };
}
