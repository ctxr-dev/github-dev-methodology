import { escapeRefused } from "../text-classes.mjs";

export const SESSION_TEXT_MAX = 200;

function cutAt(text, max) {
  let kept = "";
  for (const char of text) {
    if (kept.length + char.length > max) break;
    kept += char;
  }
  return kept;
}

export function filterSessionText(text) {
  if (text === null) return null;
  const unmarked = String(text).replace(/<[^>]*>/g, " ").replace(/[<>]/g, "");
  const escaped = escapeRefused(escapeRefused(unmarked, { plain: true }));
  return cutAt(escaped.replace(/\s+/g, " ").trim(), SESSION_TEXT_MAX);
}
