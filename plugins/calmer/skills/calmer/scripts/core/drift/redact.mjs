export const LINE_LIMIT = 40;

const TOKENS = /\b(?:gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{16,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,})\b/g;
const JWT_HEAD = /\beyJ/g;
const JWT_BODY = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/y;
const WORD_RUN = /[A-Za-z0-9_-]*/y;
const BEARER = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const ASSIGNED = /(?<![A-Za-z0-9_-])((?:[A-Za-z0-9_-]*(?:token|secret|password|passwd|apikey|api_key|api-key))\s*[=:]\s*)\S+/gi;
const EMAIL_DOMAIN = /@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/y;
const LOCAL_PART = /[A-Za-z0-9._%+-]/;
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const USERINFO = /:\/\/(?!<token>@)[^\s/?#@]+@(?=[^\s/?#@])/g;
const OTHER_HOME = /(?<![A-Za-z0-9_~])~(?=[A-Za-z_])[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*/g;

const LETTER_ONLY_FROM = 6;
const letterOnlyName = (name) => new RegExp(`(?<![A-Za-z])${escape(name)}(?![A-Za-z])`, "gi");

function redactJwts(text) {
  let out = "";
  let kept = 0;
  JWT_HEAD.lastIndex = 0;
  for (let head = JWT_HEAD.exec(text); head !== null; head = JWT_HEAD.exec(text)) {
    JWT_BODY.lastIndex = head.index;
    if (JWT_BODY.test(text)) {
      out += `${text.slice(kept, head.index)}<token>`;
      kept = JWT_BODY.lastIndex;
      JWT_HEAD.lastIndex = kept;
    } else {
      WORD_RUN.lastIndex = head.index;
      WORD_RUN.test(text);
      JWT_HEAD.lastIndex = WORD_RUN.lastIndex;
    }
  }
  return out + text.slice(kept);
}

function redactEmails(text) {
  let out = "";
  let kept = 0;
  for (let at = text.indexOf("@"); at !== -1; at = text.indexOf("@", at + 1)) {
    let start = at;
    while (start > kept && LOCAL_PART.test(text[start - 1])) start -= 1;
    EMAIL_DOMAIN.lastIndex = at;
    if (start === at || !EMAIL_DOMAIN.test(text)) continue;
    out += `${text.slice(kept, start)}<email>`;
    kept = EMAIL_DOMAIN.lastIndex;
    at = kept - 1;
  }
  return out + text.slice(kept);
}

export function redactText(text, { home, user } = {}) {
  let out = redactEmails(redactJwts(String(text ?? ""))
    .replace(TOKENS, "<token>")
    .replace(BEARER, "$1 <token>")
    .replace(ASSIGNED, "$1<token>")
    .replace(USERINFO, "://<user>@")
    .replace(OTHER_HOME, "~<user>"));
  if (typeof home === "string" && home.length > 1) out = out.replaceAll(home, "~");
  if (typeof user === "string" && user.length > 1) out = out.replace(user.length >= LETTER_ONLY_FROM ? letterOnlyName(user) : new RegExp(`(?<![A-Za-z0-9_])${escape(user)}(?![A-Za-z0-9_])`, "g"), "<user>");
  return out;
}

export function cutLines(text, limit = LINE_LIMIT) {
  const lines = String(text ?? "").split("\n");
  return { text: lines.slice(0, limit).join("\n"), cut: lines.length > limit };
}
