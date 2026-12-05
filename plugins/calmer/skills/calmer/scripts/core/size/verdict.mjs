import { EXIT } from "../output.mjs";
import { measure } from "./measure.mjs";
import { LIMITS, SPLITTING_GUIDE } from "./limits.mjs";

const over = (measured, limit) => measured.lines > limit.lines || measured.files > limit.files;
const limitText = (limit) => `${limit.lines} lines or ${limit.files} files`;
const largestText = (largest) => `largest files: ${largest.map((file) => `${file.path} (${file.lines})`).join(", ")}`;

export function sizeVerdict({ mode, measured, guide = true, complete = true }) {
  if (mode === "off") return Object.freeze({ exit: EXIT.ok, level: "silent", lines: Object.freeze([]) });
  const loud = over(measured, LIMITS.loud);
  const warn = over(measured, LIMITS.warn);
  const lines = [`size: ${complete ? "" : "at least "}${measured.lines} changed lines in ${measured.files} files${measured.excluded > 0 ? `, ${measured.excluded} excluded` : ""}`];
  if (measured.largest.length > 0) lines.push(largestText(measured.largest));
  if (loud) lines.push(mode === "block" ? `over the limit of ${limitText(LIMITS.loud)}: split the work into smaller pull requests first` : `this is much larger than ${limitText(LIMITS.loud)}: smaller pull requests are easier to review and to undo`);
  else if (warn) lines.push(`larger than ${limitText(LIMITS.warn)}: smaller pull requests are easier to review and to undo`);
  if (warn && guide) lines.push(`if you have no rule of your own for splitting, the default guide is ${SPLITTING_GUIDE}`);
  return Object.freeze({ exit: mode === "block" && loud ? EXIT.notReady : EXIT.ok, level: loud ? "loud" : warn ? "warn" : "ok", lines: Object.freeze(lines) });
}

export function sizeFor(settings, { files, complete }) {
  const measured = measure(files, settings.exclude);
  return Object.freeze({ measured, verdict: sizeVerdict({ mode: settings.sizeMode, measured, guide: settings.guide !== "off", complete }) });
}
