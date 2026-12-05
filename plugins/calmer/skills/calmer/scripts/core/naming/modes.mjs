import { uniqueBranch } from "./collide.mjs";
import { NamingError } from "./errors.mjs";
import { render } from "./render.mjs";
import { parseTemplate } from "./template.mjs";

export const OPTION_IDS = Object.freeze(["calmer", "custom", "calmer-prefixed", "own"]);
export const MODES = Object.freeze(["template", "own"]);
export const CARD_OPTIONS = Object.freeze({
  branch: OPTION_IDS,
  title: Object.freeze(["calmer", "custom", "own"]),
  body: Object.freeze(["calmer", "custom", "own"]),
});
export const BUILT_IN = Object.freeze({
  branch: "[<type>/][<key>-]<title:max40>",
  title: "<type>[(<scope>)]: <title>",
  body: "## Summary\n\n<title>\n\n## How it was checked\n\n[Work item: <key>]",
});
export const PREFIXED_BRANCH = `calmer/${BUILT_IN.branch}`;

function shapeOf(kind, stored) {
  const value = stored ?? { mode: "template" };
  if (typeof value !== "object" || !MODES.includes(value.mode)) throw new NamingError("bad-answer", `naming.${kind} must be {mode, template} with the mode template or own`);
  if (value.template !== undefined && typeof value.template !== "string") throw new NamingError("bad-answer", `naming.${kind}.template must be text`);
  return value;
}

export function templateOf(kind, stored) {
  const value = shapeOf(kind, stored);
  return value.mode === "own" ? null : (value.template ?? BUILT_IN[kind]);
}

export function optionOf(kind, stored) {
  const value = shapeOf(kind, stored);
  if (value.mode === "own") return "own";
  if (value.template === undefined || value.template === BUILT_IN[kind]) return "calmer";
  return kind === "branch" && value.template === PREFIXED_BRANCH ? "calmer-prefixed" : "custom";
}

export function answerFor(kind, option, typed) {
  if (!(CARD_OPTIONS[kind] ?? []).includes(option)) throw new NamingError("unknown-option", `${option} is not a card for the ${kind} (the cards are ${(CARD_OPTIONS[kind] ?? []).join(", ")})`);
  if (option === "own") return { mode: "own" };
  if (option === "calmer") return { mode: "template", template: BUILT_IN[kind] };
  if (option === "calmer-prefixed") return { mode: "template", template: PREFIXED_BRANCH };
  parseTemplate(typed, kind);
  return { mode: "template", template: typed };
}

export function renderText(kind, stored, values, { key = values?.key ?? null, existing = null } = {}) {
  const template = templateOf(kind, stored);
  if (template === null) return null;
  const text = render(kind, template, values);
  return kind === "branch" && existing !== null ? uniqueBranch(text, { key, existing }) : text;
}
