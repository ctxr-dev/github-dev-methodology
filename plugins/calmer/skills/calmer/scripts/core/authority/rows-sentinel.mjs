import { SETTINGS_STATE } from "./sentinel-state.mjs";

const MERGE_CLASS = new Set(["merge", "auto_merge", "pr"]);

const BLOCKED = "Blocked: Calmer's settings vanished: run calmer doctor in a terminal. This action may be one you locked, and a quick Yes must not answer for a lock you may have set to Never. It stays blocked until the settings are back.";

const LOCKED = {
  label: "run this call while Calmer's settings are missing",
  text: "Calmer's settings vanished: run calmer doctor. Calmer asks because your locks and answers are stored in those settings, so when they are missing it cannot know what you want and will not guess.",
  codexText: "Calmer's settings vanished: run calmer doctor in a terminal. Codex cannot ask you here, so this action is blocked until then.",
};

const RESTORE = {
  label: "write new settings while the old ones are missing",
  text: "Calmer's settings vanished: run calmer doctor. If you write new settings now, they replace locks you may have had, for example a merge lock set to Never, with Calmer's built-in defaults. Write new settings anyway?",
  codexText: "Blocked: Calmer's settings vanished: run calmer doctor in a terminal first. Codex cannot ask you here, so Calmer cannot write new settings until then.",
};

const framed = (rule, text) => `${rule}: ${text}`;
const denial = (rule, text) => ({ decision: "deny", rule, reason: framed(rule, text), mapped: true });
const question = (rule, context, { label, text, codexText }) => (context.client === "codex" ? denial(rule, codexText) : { decision: "ask", rule, reason: framed(rule, text), action: label });

const isVanished = (context) => context.settingsState === SETTINGS_STATE.vanished;
const isInterpreterText = (unit) => unit.kind === "interpreter-text";
const touchesProtectedPath = (context) => context.protectedVerdict != null && context.protectedVerdict.decision !== "allow";
const calmerCommands = (unit) => (unit.call?.segments ?? []).flatMap((segment) => segment.commands ?? []).filter((command) => command.tool === "calmer");
const restoresSettings = ({ path }) => path[0] === "init" || (path[0] === "config" && path[1] === "set");

function lockClassesOf(unit, context) {
  if (typeof context.lockClasses !== "function") throw new TypeError("the vanished-settings row needs context.lockClasses");
  return context.lockClasses(unit);
}

function matchVanished(unit, context) {
  if (!isVanished(context)) return null;
  const locks = lockClassesOf(unit, context);
  if (locks.some((key) => MERGE_CLASS.has(key)) && !isInterpreterText(unit)) return denial("vanished-settings", BLOCKED);
  return locks.length > 0 || touchesProtectedPath(context) ? question("vanished-settings", context, LOCKED) : null;
}

function matchRestore(unit, context) {
  if (!isVanished(context)) return null;
  return calmerCommands(unit).some(restoresSettings) ? question("vanished-restore", context, RESTORE) : null;
}

export const rows = [
  { id: "vanished-settings", match: matchVanished },
  { id: "vanished-restore", match: matchRestore },
];
