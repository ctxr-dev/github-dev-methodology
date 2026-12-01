import { isAuthorityChange, verifyApply } from "../preview.mjs";
import { findRefused } from "../text-classes.mjs";
import { buildQuestion, commandOf, countLines, fits, tooLongSentence } from "./preview-question.mjs";

export const GATE_REASON = "The preview you saw is not the one that would run: make a new one";

const refuse = (cause) => ({ decision: "deny", rule: "preview-gate", reason: GATE_REASON, cause });

async function firstHit(parts, mask) {
  for (const part of parts) {
    let masked;
    try {
      masked = String(await mask(part));
    } catch {
      return "mask-failed";
    }
    if (masked !== part) return "masker";
    if (part.split("\n").some((line) => findRefused(line).length > 0)) return "class";
  }
  return null;
}

function verify(args) {
  try {
    return verifyApply(args);
  } catch {
    return { ok: false, reason: "unreadable" };
  }
}

export async function gatePreview({ id, readPreview, mask, now = Date.now(), repo, session = null, home, resolveHome, limits = {} }) {
  const preview = await readPreview(id);
  if (preview === null || preview === undefined) return refuse("missing");
  const verdict = verify({ preview, id, now, repo, session, home, ...(resolveHome === undefined ? {} : { resolveHome }) });
  if (!verdict.ok) return refuse(verdict.reason);
  const question = buildQuestion(preview);
  if (question === null) return refuse("unshown");
  const hit = await firstHit(question.parts, mask);
  if (hit !== null) return refuse(hit);
  const shown = { text: question.text, chars: question.text.length, lines: countLines(question.text), kind: preview.kind, id: preview.id };
  if (question.terminalOnly === true || !fits(question.text, limits)) return { decision: "deny", rule: "preview-too-long", reason: tooLongSentence(preview), cause: "too-long", ...shown };
  return { decision: "ask", rule: "apply-ask", reason: question.text, authorityChange: isAuthorityChange(preview), command: commandOf(preview), ...shown };
}
