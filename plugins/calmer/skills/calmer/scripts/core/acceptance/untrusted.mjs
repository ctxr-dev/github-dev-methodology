import { untrustedBlock } from "../secrets/mask.mjs";

export const VERIFY_FLAG = "from the ticket: ask before running";
export const TRUSTED_ROLES = Object.freeze(["admin", "maintain", "write"]);
export const TRUSTED_LEGACY = Object.freeze(["admin", "write"]);

const MARKER_START = /^\s*(?:plan|lease|claim)\s*[=:]/i;
const VERIFY_LINE = /^\s*(?:[-*]\s+)?(?:\[[ xX]\]\s+)?VERIFY:\s*([\s\S]*)$/;
const MAX_PASSES = 16;

function stripOnce(text) {
  let kept = "";
  let at = 0;
  let close = -2;
  for (;;) {
    const open = text.indexOf("<!--", at);
    if (open < 0) return kept + text.slice(at);
    if (close !== -1 && close < open + 4) close = text.indexOf("-->", open + 4);
    const end = close < 0 ? text.length : close + 3;
    kept += text.slice(at, open);
    if (MARKER_START.test(text.slice(open + 4, end))) {
      at = end;
      continue;
    }
    const inner = text.indexOf("<!--", open + 4);
    if (inner >= 0 && inner < end) {
      kept += "<!--";
      at = open + 4;
    } else {
      kept += text.slice(open, end);
      at = end;
    }
  }
}

export function stripMarkers(text) {
  let current = String(text ?? "");
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    const next = stripOnce(current);
    if (next === current) return current;
    current = next;
  }
  return current.replaceAll("<!--", "<!- -");
}

export function wrapForge(source, items) {
  return untrustedBlock(source, items.map(({ who, association = "none", text }) => ({ who, association, text: stripMarkers(text) })));
}

export const isVerifyLine = (line) => VERIFY_LINE.test(line);

export function verifyLines(text) {
  const found = [];
  for (const line of String(text ?? "").split("\n")) {
    const match = VERIFY_LINE.exec(line);
    if (match !== null) found.push(match[1].trim());
  }
  return found;
}

export function trustedPermission(found) {
  if (found === null || typeof found !== "object") return false;
  if (typeof found.role_name === "string") return TRUSTED_ROLES.includes(found.role_name);
  return TRUSTED_LEGACY.includes(found.permission);
}

export async function authorTrusted(permissionOf, login) {
  if (typeof login !== "string" || login === "") return false;
  try {
    return trustedPermission(await permissionOf(login));
  } catch {
    return false;
  }
}

export const flagVerify = (text, { trusted }) => verifyLines(text).map((line) => ({ line, flag: trusted === true ? null : VERIFY_FLAG }));

export function permissionReader(transport, { owner, repo }) {
  return async (login) => (await transport.rest("GET", `repos/${owner}/${repo}/collaborators/${encodeURIComponent(login)}/permission`)).body;
}
