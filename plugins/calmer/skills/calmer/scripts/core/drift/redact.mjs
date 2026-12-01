export const LINE_LIMIT = 40;

const TOKENS = /\b(?:gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{16,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g;
const BEARER = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const ASSIGNED = /\b((?:[A-Za-z0-9_-]*(?:token|secret|password|passwd|apikey|api_key|api-key))\s*[=:]\s*)\S+/gi;
const EMAILS = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function redactText(text, { home, user } = {}) {
  let out = String(text ?? "")
    .replace(TOKENS, "<token>")
    .replace(BEARER, "$1 <token>")
    .replace(ASSIGNED, "$1<token>")
    .replace(EMAILS, "<email>");
  if (typeof home === "string" && home.length > 1) out = out.replaceAll(home, "~");
  if (typeof user === "string" && user.length > 1) out = out.replace(new RegExp(`(?<![A-Za-z0-9_])${escape(user)}(?![A-Za-z0-9_])`, "g"), "<user>");
  return out;
}

export function cutLines(text, limit = LINE_LIMIT) {
  const lines = String(text ?? "").split("\n");
  return { text: lines.slice(0, limit).join("\n"), cut: lines.length > limit };
}
