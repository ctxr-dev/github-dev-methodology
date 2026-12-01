import { ANSWER_KEYS, ANSWER_KINDS, DECISIONS, REASON_MAX } from "../core/launcher-contract.mjs";

const SHORT_ESCAPES = Object.freeze({ '"': '\\"', "\\": "\\\\" });
const hex4 = (unit) => `\\u${unit.toString(16).padStart(4, "0")}`;

function escapeCodePoint(char) {
  const code = char.codePointAt(0);
  if (code >= 0x20 && code <= 0x7e) return SHORT_ESCAPES[char] ?? char;
  if (code > 0xffff) return hex4(char.charCodeAt(0)) + hex4(char.charCodeAt(1));
  return hex4(code);
}

export function escapeReason(text, max = REASON_MAX) {
  return Array.from(String(text ?? ""))
    .slice(0, max)
    .map(escapeCodePoint)
    .join("");
}

const key = (name) => `"${ANSWER_KEYS[name]}"`;

export function answerLine(answer) {
  const decision = answer?.[ANSWER_KEYS.decision];
  if (!Object.values(DECISIONS).includes(decision)) throw new Error("calmer: an answer needs d of allow, deny or ask");
  const head = `{${key("decision")}:"${decision}"`;
  if (decision === DECISIONS.allow) {
    const kind = answer[ANSWER_KEYS.kind];
    if (kind === undefined) return `${head}}`;
    if (kind !== ANSWER_KINDS.doctor) throw new Error("calmer: an allow answer takes no kind but doctor");
    return `${head},${key("kind")}:"${kind}"}`;
  }
  const reason = answer[ANSWER_KEYS.reason];
  if (typeof reason !== "string" || reason === "") throw new Error("calmer: a deny or ask answer needs a reason");
  return `${head},${key("reason")}:"${escapeReason(reason)}"}`;
}

export const outputLine = (out) => JSON.stringify(out ?? {});
