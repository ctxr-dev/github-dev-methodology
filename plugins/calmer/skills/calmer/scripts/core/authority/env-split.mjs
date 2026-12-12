import { Word } from "./words.mjs";

const BLANKS = new Set([" ", "\t", "\n", "\v", "\f", "\r"]);
const CONTROL_LETTERS = { n: "\n", t: "\t", f: "\f", r: "\r", v: "\v" };
const ESCAPED_LITERALS = new Set(["\\", "#", "$", "'", '"']);
const SAFE_WORD = /^[A-Za-z0-9_./:@%+,-][A-Za-z0-9_./:=@%+,-]*$/;
const SHELL_PATTERN = /[*?[~{]/;
const PLACEHOLDER = "ENV_SPLIT_WORD";

export function splitEnvString(input, shellExpanded = false) {
  const words = [];
  let text = "";
  let started = false;
  let dynamic = false;
  let quote = null;
  const add = (piece) => {
    text += piece;
    started = true;
  };
  const flush = () => {
    if (started) words.push({ text, dynamic: dynamic || (shellExpanded && SHELL_PATTERN.test(text)) });
    text = "";
    started = false;
    dynamic = false;
  };
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    const next = input[i + 1];
    if (quote === "'") {
      if (char === "'") quote = null;
      else if (char === "\\" && (next === "\\" || next === "'")) {
        add(next);
        i += 1;
      } else add(char);
    } else if (char === "\\") {
      if (next === "c") break;
      if (next === "_" && quote === null) flush();
      else if (next === "_") add(" ");
      else if (CONTROL_LETTERS[next] !== undefined) add(CONTROL_LETTERS[next]);
      else if (ESCAPED_LITERALS.has(next)) add(next);
      else {
        add("\\");
        continue;
      }
      i += 1;
    } else if (char === '"') {
      quote = quote === '"' ? null : '"';
      started = true;
    } else if (quote === null && char === "'") {
      quote = "'";
      started = true;
    } else if (quote === null && BLANKS.has(char)) flush();
    else if (quote === null && char === "#" && !started) {
      while (i < input.length && input[i] !== "\n") i += 1;
    } else {
      if (char === "$" || char === "`") dynamic = true;
      add(char);
    }
  }
  flush();
  return words;
}

export function envWordText({ text, dynamic }) {
  if (dynamic) return `"$${PLACEHOLDER}"`;
  if (SAFE_WORD.test(text)) return text;
  return `'${text.replaceAll("'", "'\\''")}'`;
}

export function pseudoWord(raw, text, dynamic, envText = text) {
  const word = new Word();
  word.raw = raw;
  word.parts = [dynamic ? { kind: "double", text, hasDollar: true } : { kind: "bare", text }];
  word.flags.dollar = dynamic;
  word.envText = envText;
  return word;
}

export const splitWord = (piece) => pseudoWord(envWordText(piece), piece.dynamic ? `$${PLACEHOLDER}` : piece.text, piece.dynamic, piece.text);

export function assignmentWord(name, value, dynamic) {
  const text = dynamic ? `$${PLACEHOLDER}` : value;
  return pseudoWord(`${name}=${envWordText({ text: value, dynamic })}`, `${name}=${text}`, dynamic, `${name}=${value}`);
}
