import { escapeRefused } from "../text-classes.mjs";

export const SESSION_TEXT_MAX = 200;

export function filterSessionText(text) {
  if (text === null) return null;
  const unmarked = String(text).replace(/<[^>]*>/g, " ").replace(/[<>]/g, "");
  const plain = escapeRefused(unmarked, { plain: true }).replace(/\s+/g, " ").trim();
  return [...plain].slice(0, SESSION_TEXT_MAX).join("");
}
