import { escapeRefused } from "../text-classes.mjs";

export const REF_LABEL = "<ref>";
export const NAME_LIMIT = 40;
const ELLIPSIS = "...";

export async function printRef(ref, masker) {
  const full = String(ref);
  if ((await masker.mask(full)) !== full) return REF_LABEL;
  const rest = full.replace(/^refs\//, "");
  const slash = rest.indexOf("/");
  const kind = slash < 0 ? "" : rest.slice(0, slash + 1);
  const letters = Array.from(slash < 0 ? rest : rest.slice(slash + 1));
  const name = letters.length > NAME_LIMIT ? `${letters.slice(0, NAME_LIMIT).join("")}${ELLIPSIS}` : letters.join("");
  return escapeRefused(`${kind}${name}`);
}
